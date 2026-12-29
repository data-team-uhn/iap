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

import java.util.ArrayList;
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

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.RankedServices;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;

import static io.uhndata.iap.submissions.internal.DossierFixture.ACTOR;
import static io.uhndata.iap.submissions.internal.DossierFixture.STUDY_VERSION;
import static io.uhndata.iap.submissions.internal.DossierFixture.SUBMISSIONS;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link CarryOverHandler}: it hands a follow-up, the submission it follows and the links between
 * their schemas to every carrier.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CarryOverHandlerTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    /** What each carrier was asked, in order. */
    private final List<String> asked = new ArrayList<>();

    private DossierFixture fixture;

    private CarryOverHandler handler;

    private Resource original;

    private Resource followUp;

    @BeforeEach
    void setUp() throws PersistenceException, RepositoryException, WorkflowException
    {
        this.fixture = DossierFixture.installIn(this.context);
        this.context.addModelsForClasses(Question.class);
        LinkServices.installIn(this.context).defineInternal("carriesOver");
        final SubmissionRaiser raiser = new SubmissionRaiser();
        this.original = raiser.raise(this.fixture.resource(SUBMISSIONS), "Caffeine and code quality", STUDY_VERSION);
        this.followUp = raiser.raise(this.fixture.resource(SUBMISSIONS), "An amendment", STUDY_VERSION);
        this.context.resourceResolver().commit();
        this.handler = this.context.registerInjectActivateService(new CarryOverHandler());
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(CarryOverHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void asksEveryCarrierWithTheFollowUpAndItsOriginal() throws Exception
    {
        ReferenceUtils.setReference(this.followUp, "follows", this.original);
        carriers(recording("answers"), recording("documents"));

        this.handler.execute(this.taskContext(this.followUp.getPath()));

        final String pair = this.followUp.getPath() + " from " + this.original.getPath() + " along []";
        assertEquals(List.of("answers " + pair, "documents " + pair), this.asked);
    }

    @Test
    void passesOnTheLinksBetweenTheTwoSchemaVersions() throws Exception
    {
        final Resource source = this.question(STUDY_VERSION + "/title");
        final Resource part = this.question("/Schemas/amendment/v1/title");
        part.adaptTo(Linkable.class).addLink(source.adaptTo(Content.class), "carriesOver", null);
        final Resource amendment = new SubmissionRaiser().raise(this.fixture.resource(SUBMISSIONS), "Amended",
            "/Schemas/amendment/v1");
        ReferenceUtils.setReference(amendment, "follows", this.original);
        this.context.resourceResolver().commit();
        carriers(recording("answers"));

        this.handler.execute(this.taskContext(amendment.getPath()));

        assertEquals(List.of("answers " + amendment.getPath() + " from " + this.original.getPath() + " along ["
            + part.getPath() + " <- " + source.getPath() + "]"), this.asked);
    }

    @Test
    void refusesASubmissionThatFollowsNone()
    {
        carriers(recording("answers"));

        final WorkflowDefinitionException refusal = assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.taskContext(this.followUp.getPath())));

        assertEquals("The " + CarryOverHandler.HANDLER_NAME + " task only applies to a follow-up",
            refusal.getMessage());
        assertEquals(List.of(), this.asked);
    }

    @Test
    void refusesAnythingButASubmission()
    {
        final WorkflowDefinitionException refusal = assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.taskContext(null)));

        assertTrue(refusal.getMessage().startsWith(
            "The " + CarryOverHandler.HANDLER_NAME + " task only applies to submissions"));
    }

    private void carriers(final PartCarrier... carriers)
    {
        RankedServices.registerInOrder(this.context, PartCarrier.class, List.of(carriers));
    }

    private PartCarrier recording(final String kind)
    {
        return (followUp, original, links) -> this.asked.add(kind + " " + followUp.getPath() + " from "
            + original.getPath() + " along "
            + links.stream().map(link -> link.part().getPath() + " <- " + link.source().getPath()).toList());
    }

    /** A question, in a schema version that is created with it if there is none yet. */
    private Resource question(final String path) throws PersistenceException, RepositoryException
    {
        final String version = path.substring(0, path.lastIndexOf('/'));
        if (this.fixture.resource(version) == null) {
            this.fixture.schemaVersion(version);
        }
        return this.fixture.referenceable(path, Map.of(DossierFixture.TYPE, Question.RESOURCE_TYPE,
            "sling:resourceSuperType", SchemaPart.RESOURCE_TYPE));
    }

    private RecordingTaskContext taskContext(final String createdPath)
    {
        return RecordingTaskContext.aimedAt(this.fixture.resource(SUBMISSIONS)).havingCreated(createdPath)
            .actingFor(ACTOR).forEvent("followUp", Map.of()).resolvingThrough(this.context.resourceResolver())
            .build();
    }
}
