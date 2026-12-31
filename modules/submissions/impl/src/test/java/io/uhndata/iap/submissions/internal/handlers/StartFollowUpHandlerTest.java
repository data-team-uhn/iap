/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.uhndata.iap.submissions.internal.handlers;

import java.util.List;
import java.util.Map;
import java.util.Objects;

import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;
import io.uhndata.iap.schemas.models.DossierCreation;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.internal.DossierFiler;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Dossier;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.api.WorkflowResult;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.submissions.internal.DossierFixture.ACTOR;
import static io.uhndata.iap.submissions.internal.DossierFixture.OPENED_ROLE;
import static io.uhndata.iap.submissions.internal.DossierFixture.STUDY_VERSION;
import static io.uhndata.iap.submissions.internal.DossierFixture.SUBMISSIONS;
import static io.uhndata.iap.submissions.internal.DossierFixture.TYPE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link StartFollowUpHandler}: which schema a follow-up is raised against, what it records, and the
 * dossier it joins. On a real repository, for its references and links.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class StartFollowUpHandlerTest
{
    private static final String KIND = "kind";

    private static final String AMENDMENT = "Amendment";

    private static final String AMENDMENT_V2 = "/Schemas/amendment/v2";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private DossierFixture fixture;

    private StartFollowUpHandler handler;

    private Resource original;

    @BeforeEach
    void setUp() throws PersistenceException, RepositoryException, WorkflowException
    {
        this.fixture = DossierFixture.installIn(this.context);
        LinkServices.installIn(this.context).defineInternal("followUp");
        final SubmissionRaiser raiser = new SubmissionRaiser();
        this.handler = new StartFollowUpHandler(raiser, new DossierFiler());
        this.fixture.referenceable("/Schemas/amendment", Map.of(TYPE, Schema.RESOURCE_TYPE, "title", "Amendment"));
        this.fixture.referenceable("/Schemas/amendment/v1", Map.of(TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0",
            "tags", new String[] { "retired" }));
        this.fixture.referenceable(AMENDMENT_V2, Map.of(TYPE, SchemaVersion.RESOURCE_TYPE, "version", "2.0",
            "tags", new String[] { "active" }));
        this.offer(AMENDMENT, "/Schemas/amendment");
        this.original = raiser.raise(this.fixture.resource(SUBMISSIONS), "Caffeine and code quality", STUDY_VERSION);
        this.context.resourceResolver().commit();
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(StartFollowUpHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void raisesAFollowUpAgainstTheActiveVersionOfTheSchemaTheKindNames() throws Exception
    {
        final Submission followUp = this.start(Map.of(KIND, AMENDMENT));

        assertEquals(AMENDMENT_V2, followUp.getSchemaVersion().getPath());
    }

    @Test
    void followsTheOriginal() throws Exception
    {
        assertEquals(this.original.getPath(), this.start(Map.of(KIND, AMENDMENT)).getFollows().getPath());
    }

    @Test
    void recordsTheKind() throws Exception
    {
        assertEquals(AMENDMENT, this.start(Map.of(KIND, AMENDMENT)).getFollowUpKind());
    }

    @Test
    void takesTheOriginalsTitleWhenTheEventGivesNone() throws Exception
    {
        assertEquals("Caffeine and code quality", this.start(Map.of(KIND, AMENDMENT)).getTitle());
    }

    @Test
    void leavesTheFollowUpOfAnUntitledSubmissionUntitled() throws Exception
    {
        Objects.requireNonNull(this.original.adaptTo(ModifiableValueMap.class)).remove("title");

        assertNull(this.start(Map.of(KIND, AMENDMENT)).getTitle());
    }

    @Test
    void raisesADraft() throws Exception
    {
        final Submission followUp = this.start(Map.of(KIND, AMENDMENT));

        final String[] tags = this.fixture.resource(followUp.getPath()).getValueMap().get("tags", new String[0]);
        assertTrue(List.of(tags).contains("draft"));
    }

    @Test
    void takesTheTitleTheEventGives() throws Exception
    {
        assertEquals("Caffeine and code quality, amended",
            this.start(Map.of(KIND, AMENDMENT, "title", "Caffeine and code quality, amended")).getTitle());
    }

    @Test
    void namesTheFollowUpRaisedForTheHistory() throws Exception
    {
        final RecordingTaskContext starting = this.taskContext(Map.of(KIND, AMENDMENT));

        this.handler.execute(starting);

        final String raised = (String) starting.getVariable(WorkflowResult.CREATED_PATH_VARIABLE);
        assertEquals(List.of(new RecordedRole(raised, "raised")), starting.getRoles());
    }

    @Test
    void startsAFollowUpOfASubmissionOnARetiredVersion() throws Exception
    {
        this.fixture.resource(STUDY_VERSION).adaptTo(ModifiableValueMap.class).put("tags", new String[] { "retired" });
        this.context.resourceResolver().commit();

        assertEquals(AMENDMENT_V2, this.start(Map.of(KIND, AMENDMENT)).getSchemaVersion().getPath());
    }

    @Test
    void refusesAKindTheOriginalDoesNotOffer()
    {
        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(this.taskContext(Map.of(KIND, "Renewal"))));
        assertEquals("This submission offers no follow-up of the kind Renewal", refusal.getMessage());
    }

    @Test
    void refusesAKindLinkedToSomethingOtherThanASchema() throws Exception
    {
        this.offer("Renewal", "/Schemas/amendment/v1");

        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(this.taskContext(Map.of(KIND, "Renewal"))));
        assertEquals("This submission offers no follow-up of the kind Renewal", refusal.getMessage());
    }

    @Test
    void requiresAKind()
    {
        assertThrows(InvalidPayloadException.class, () -> this.handler.execute(this.taskContext(Map.of())));
    }

    @Test
    void refusesAFollowUpWhoseSchemaTakesNoNewSubmissions() throws Exception
    {
        this.fixture.referenceable("/Schemas/renewal", Map.of(TYPE, Schema.RESOURCE_TYPE, "title", "Renewal"));
        this.offer("Renewal", "/Schemas/renewal");

        final InvalidPayloadException refusal = assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(this.taskContext(Map.of(KIND, "Renewal"))));
        assertEquals("No version of /Schemas/renewal takes new submissions", refusal.getMessage());
    }

    @Test
    void filesTheFollowUpInNoDossierWhenTheOriginalsVersionNamesNoType() throws Exception
    {
        final Submission followUp = this.start(Map.of(KIND, AMENDMENT));

        assertNull(followUp.getDossier());
        assertNull(this.fixture.resource(this.original.getPath()).adaptTo(Submission.class).getDossier());
    }

    @Test
    void createsTheDossierOfTheOriginalsTypeForItsFirstFollowUp() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);

        final Submission followUp = this.start(Map.of(KIND, AMENDMENT));

        final Dossier dossier = followUp.getDossier();
        assertTrue(dossier.getPath().startsWith("/Dossiers/"));
        assertEquals("Study", dossier.getDossierType().getLabel());
        assertEquals(dossier.getPath(),
            this.fixture.resource(this.original.getPath()).adaptTo(Submission.class).getDossier().getPath());
    }

    @Test
    void namesANewDossierOpenedForTheHistory() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);
        final RecordingTaskContext starting = this.taskContext(Map.of(KIND, AMENDMENT));

        this.handler.execute(starting);

        final String dossier = this.fixture.resource(this.original.getPath()).adaptTo(Submission.class).getDossier()
            .getPath();
        assertTrue(starting.getRoles().contains(new RecordedRole(dossier, OPENED_ROLE)));
    }

    @Test
    void recordsWhoOpenedTheDossier() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);

        final Dossier dossier = this.start(Map.of(KIND, AMENDMENT)).getDossier();

        assertEquals(ACTOR, this.fixture.resource(dossier.getPath()).getValueMap().get("createdBy"));
    }

    @Test
    void namesOnlyTheFollowUpWhenItJoinsAnExistingDossier() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);
        this.start(Map.of(KIND, AMENDMENT));
        final RecordingTaskContext starting = this.taskContext(Map.of(KIND, AMENDMENT));

        this.handler.execute(starting);

        final String raised = (String) starting.getVariable(WorkflowResult.CREATED_PATH_VARIABLE);
        assertEquals(List.of(new RecordedRole(raised, "raised")), starting.getRoles());
    }

    @Test
    void filesAnOriginalThatIsCheckedIn() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);
        this.context.resourceResolver().adaptTo(Session.class).getWorkspace().getVersionManager()
            .checkin(this.original.getPath());

        final Dossier dossier = this.start(Map.of(KIND, AMENDMENT)).getDossier();

        assertEquals(dossier.getPath(),
            this.fixture.resource(this.original.getPath()).adaptTo(Submission.class).getDossier().getPath());
    }

    @Test
    void opensTheFollowUpsOwnDossierWhenTheOriginalHasNeitherADossierNorAType() throws Exception
    {
        this.fixture.giveADossierType(AMENDMENT_V2, DossierCreation.ALWAYS);

        final Dossier dossier = this.start(Map.of(KIND, AMENDMENT)).getDossier();

        assertTrue(dossier.getPath().startsWith("/Dossiers/"));
        assertNull(this.fixture.resource(this.original.getPath()).adaptTo(Submission.class).getDossier());
    }

    @Test
    void leavesTheFollowUpWithoutADossierWhenNeitherTypeOpensOneYet() throws Exception
    {
        this.fixture.giveADossierType(AMENDMENT_V2, DossierCreation.WHEN_NEEDED);

        assertNull(this.start(Map.of(KIND, AMENDMENT)).getDossier());
    }

    @Test
    void joinsTheOriginalsDossierWhateverItsOwnType() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);
        this.fixture.giveADossierType(AMENDMENT_V2, DossierCreation.ALWAYS);

        final Dossier dossier = this.start(Map.of(KIND, AMENDMENT)).getDossier();

        assertEquals(dossier.getPath(),
            this.fixture.resource(this.original.getPath()).adaptTo(Submission.class).getDossier().getPath());
    }

    @Test
    void joinsTheDossierTheOriginalAlreadyHas() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);
        final Dossier first = this.start(Map.of(KIND, AMENDMENT)).getDossier();

        final Dossier second = this.start(Map.of(KIND, AMENDMENT)).getDossier();

        assertEquals(first.getPath(), second.getPath());
    }

    private Submission start(final Map<String, Object> payload) throws WorkflowException, PersistenceException
    {
        final RecordingTaskContext starting = this.taskContext(payload);
        this.handler.execute(starting);
        this.context.resourceResolver().commit();
        return this.fixture.resource((String) starting.getVariable(WorkflowResult.CREATED_PATH_VARIABLE))
            .adaptTo(Submission.class);
    }

    private RecordingTaskContext taskContext(final Map<String, Object> payload)
    {
        return RecordingTaskContext.aimedAt(this.fixture.resource(this.original.getPath())).actingFor(ACTOR)
            .forEvent("followUp", payload).resolvingThrough(this.context.resourceResolver()).build();
    }

    private void offer(final String kind, final String schemaPath) throws PersistenceException
    {
        this.fixture.resource("/Schemas/study").adaptTo(Linkable.class)
            .addLink(this.fixture.resource(schemaPath).adaptTo(Content.class), "followUp", kind);
        this.context.resourceResolver().commit();
    }
}
