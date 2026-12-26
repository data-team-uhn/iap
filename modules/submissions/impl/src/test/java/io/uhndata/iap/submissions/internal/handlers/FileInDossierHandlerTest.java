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

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.DossierCreation;
import io.uhndata.iap.submissions.internal.DossierFiler;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Dossier;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.submissions.internal.DossierFixture.ACTOR;
import static io.uhndata.iap.submissions.internal.DossierFixture.OPENED_ROLE;
import static io.uhndata.iap.submissions.internal.DossierFixture.STUDY_VERSION;
import static io.uhndata.iap.submissions.internal.DossierFixture.SUBMISSIONS;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link FileInDossierHandler}: which new submissions get a dossier of their own, and what opening one
 * records. Each test files the submission before it is saved, as the step does.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class FileInDossierHandlerTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final SubmissionRaiser raiser = new SubmissionRaiser();

    private final FileInDossierHandler handler = new FileInDossierHandler(new DossierFiler());

    private DossierFixture fixture;

    @BeforeEach
    void setUp() throws PersistenceException, RepositoryException
    {
        this.fixture = DossierFixture.installIn(this.context);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(FileInDossierHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void opensADossierOfTheTypeForASubmissionWhoseTypeOpensOneAlways() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.ALWAYS);

        final Dossier dossier = this.file(this.raise()).getDossier();

        assertTrue(dossier.getPath().startsWith("/Dossiers/"));
        assertEquals("Study", dossier.getDossierType().getLabel());
    }

    @Test
    void namesTheDossierOpenedForTheHistory() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.ALWAYS);
        final Resource submission = this.raise();
        final RecordingTaskContext filing = this.taskContext(submission.getPath());

        this.handler.execute(filing);

        final String dossier = submission.adaptTo(Submission.class).getDossier().getPath();
        assertEquals(List.of(new RecordedRole(dossier, OPENED_ROLE)), filing.getRoles());
    }

    @Test
    void recordsWhoOpenedTheDossier() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.ALWAYS);

        final Dossier dossier = this.file(this.raise()).getDossier();

        assertEquals(ACTOR, this.fixture.resource(dossier.getPath()).getValueMap().get("createdBy"));
    }

    @Test
    void leavesADossierForTheFirstFollowUpWhenTheTypeWaitsForOne() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.WHEN_NEEDED);

        this.assertFiledInNone(this.raise());
    }

    @Test
    void leavesASubmissionWhoseVersionNamesNoDossierTypeWithoutOne() throws Exception
    {
        this.assertFiledInNone(this.raise());
    }

    @Test
    void keepsTheDossierASubmissionAlreadyNames() throws Exception
    {
        this.fixture.giveADossierType(STUDY_VERSION, DossierCreation.ALWAYS);
        final Resource submission = this.raise();
        final Resource existing = this.context.resourceResolver().create(this.fixture.resource("/Dossiers"),
            "existing", Map.of("jcr:primaryType", "sub:Dossier"));
        ReferenceUtils.setReference(submission, "dossier", existing);
        final RecordingTaskContext filing = this.taskContext(submission.getPath());

        this.handler.execute(filing);

        assertEquals(existing.getPath(), submission.adaptTo(Submission.class).getDossier().getPath());
        assertEquals(List.of(), filing.getRoles());
    }

    @Test
    void refusesAnythingButASubmission()
    {
        final WorkflowDefinitionException refusal = assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.taskContext(null)));
        assertTrue(refusal.getMessage().startsWith(
            "The " + FileInDossierHandler.HANDLER_NAME + " task only applies to submissions"));
    }

    private void assertFiledInNone(final Resource submission) throws WorkflowException, PersistenceException
    {
        final RecordingTaskContext filing = this.taskContext(submission.getPath());

        this.handler.execute(filing);

        assertNull(submission.adaptTo(Submission.class).getDossier());
        assertEquals(List.of(), filing.getRoles());
    }

    private Resource raise() throws WorkflowException, PersistenceException
    {
        return this.raiser.raise(this.fixture.resource(SUBMISSIONS), "Caffeine and code quality", STUDY_VERSION);
    }

    private Submission file(final Resource submission) throws WorkflowException, PersistenceException
    {
        this.handler.execute(this.taskContext(submission.getPath()));
        this.context.resourceResolver().commit();
        return this.fixture.resource(submission.getPath()).adaptTo(Submission.class);
    }

    private RecordingTaskContext taskContext(final String createdPath)
    {
        return RecordingTaskContext.aimedAt(this.fixture.resource(SUBMISSIONS)).havingCreated(createdPath)
            .actingFor(ACTOR).forEvent("create", Map.of()).resolvingThrough(this.context.resourceResolver())
            .build();
    }
}
