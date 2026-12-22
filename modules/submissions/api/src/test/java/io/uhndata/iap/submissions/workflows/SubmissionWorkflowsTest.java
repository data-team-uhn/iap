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
package io.uhndata.iap.submissions.workflows;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextBuilder;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.testing.InstalledWorkflows;
import io.uhndata.iap.workflows.testing.ShippedWorkflows;
import io.uhndata.iap.workflows.testing.WorkflowPlugins;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Checks the shipped submission workflows: each diagram draws what its descriptor declares, and the engine, asked which
 * one takes the event, says how a submission is deleted.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SubmissionWorkflowsTest
{
    private static final String DELETE = "delete";

    private static final String DELETE_SUBMISSION = "deleteSubmission";

    private final SlingContext context = new SlingContextBuilder(ResourceResolverType.JCR_OAK)
        .plugin(WorkflowPlugins.ENGINE)
        .build();

    private ShippedWorkflows shipped;

    private InstalledWorkflows installed;

    @BeforeEach
    void setUp() throws IOException, RepositoryException
    {
        this.shipped = ShippedWorkflows.of(SubmissionWorkflowsTest.class);
        this.installed = this.shipped.installIn(this.context);
    }

    @Test
    void aSubmissionIsDeletedByItsCreatorOrAnAdministrator() throws WorkflowException, PersistenceException
    {
        assertEquals(DELETE_SUBMISSION, this.installed.answering(submission(), DELETE));
        assertEquals(List.of("@creator", "iap-administrators"), this.shipped.performers(DELETE_SUBMISSION));
        assertEquals(Set.of(DELETE), this.shipped.handlers(DELETE_SUBMISSION));
    }

    @Test
    void aFollowUpIsStartedByTheSubmissionsCreatorOrAnAdministrator() throws WorkflowException, PersistenceException
    {
        assertEquals("followUpSubmission", this.installed.answering(submission(), "followUp"));
        assertEquals(List.of("@creator", "iap-administrators"), this.shipped.performers("followUpSubmission"));
        assertEquals(Set.of("startFollowUp", "createParts", "markCompleteness", "startWorkflow"),
            this.shipped.handlers("followUpSubmission"));
    }

    @Test
    void theDeleteWorkflowTakesAnApprovedSubmissionToo() throws WorkflowException, PersistenceException
    {
        // The deletion veto refuses it, with its reason; a start-event guard would answer only that nothing takes it
        final Resource approved = this.context.create().resource("/Submissions/approved",
            Map.of("sling:resourceType", "sub/Submission", "tags", new String[] { "approved" }));
        this.context.resourceResolver().commit();

        assertEquals(DELETE_SUBMISSION, this.installed.answering(approved, DELETE));
    }

    @TestFactory
    Stream<DynamicTest> everyDiagramDrawsWhatItsDescriptorDeclares()
    {
        return this.shipped.names().stream().map(name -> DynamicTest.dynamicTest(name,
            () -> assertEquals(List.of(), this.shipped.diagramDifferences(name))));
    }

    @Test
    void theSubmissionsHomepageIsNotDeleted() throws WorkflowException, PersistenceException
    {
        assertNull(this.installed.answering(homepage(), DELETE));
    }

    private Resource homepage() throws PersistenceException
    {
        final Resource homepage = this.context.create().resource("/Submissions",
            Map.of("sling:resourceType", "sub/SubmissionsHomepage"));
        this.context.resourceResolver().commit();
        return homepage;
    }

    private Resource submission() throws PersistenceException
    {
        final Resource submission = this.context.create().resource("/Submissions/submission",
            Map.of("sling:resourceType", "sub/Submission"));
        this.context.resourceResolver().commit();
        return submission;
    }
}
