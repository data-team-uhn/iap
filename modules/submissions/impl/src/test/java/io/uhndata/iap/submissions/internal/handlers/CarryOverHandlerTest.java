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

import io.uhndata.iap.submissions.internal.RankedServices;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;

import static io.uhndata.iap.submissions.internal.handlers.DossierFixture.ACTOR;
import static io.uhndata.iap.submissions.internal.handlers.DossierFixture.STUDY_VERSION;
import static io.uhndata.iap.submissions.internal.handlers.DossierFixture.SUBMISSIONS;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link CarryOverHandler}: it hands a follow-up and the submission it follows to every carrier.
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

        final String pair = this.followUp.getPath() + " from " + this.original.getPath();
        assertEquals(List.of("answers " + pair, "documents " + pair), this.asked);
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
        return (followUp, original) -> this.asked.add(kind + " " + followUp.getPath() + " from " + original.getPath());
    }

    private RecordingTaskContext taskContext(final String createdPath)
    {
        return RecordingTaskContext.aimedAt(this.fixture.resource(SUBMISSIONS)).havingCreated(createdPath)
            .actingFor(ACTOR).forEvent("followUp", Map.of()).resolvingThrough(this.context.resourceResolver())
            .build();
    }
}
