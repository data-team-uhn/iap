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
package io.uhndata.iap.workflows.internal;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.jcr.RepositoryException;

import jakarta.json.JsonString;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextBuilder;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.validation.spi.ValidityCheck;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.internal.checks.StartEventCheck;
import io.uhndata.iap.workflows.internal.checks.SystemWorkflowTriggerCheck;
import io.uhndata.iap.workflows.internal.checks.SystemWorkflowWaitCheck;
import io.uhndata.iap.workflows.internal.handlers.CheckValidHandler;
import io.uhndata.iap.workflows.internal.handlers.CopyContentHandler;
import io.uhndata.iap.workflows.internal.handlers.CreateVersionHandler;
import io.uhndata.iap.workflows.internal.handlers.RetireActiveVersionsHandler;
import io.uhndata.iap.workflows.internal.handlers.SaveDiagramHandler;
import io.uhndata.iap.workflows.internal.handlers.SavePropertiesHandler;
import io.uhndata.iap.workflows.models.WorkflowFixture;
import io.uhndata.iap.workflows.testing.InstalledWorkflows;
import io.uhndata.iap.workflows.testing.ShippedWorkflows;
import io.uhndata.iap.workflows.testing.WorkflowPlugins;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks the shipped system workflows: every one is administrative and uses only known steps, and their guards make
 * up the version lifecycle, each event in each lifecycle tag answered by exactly the workflow meant for it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SystemWorkflowDefinitionsTest
{
    private static final String VERSION = "wf/WorkflowVersion";

    private static final String DEFINITION = "wf/WorkflowDefinition";

    private static final Set<String> BOUND_TYPES =
        Set.of("wf/WorkflowsHomepage", "wf/SystemWorkflowsHomepage", DEFINITION, VERSION);

    private static final Set<String> HANDLERS = Set.of("createEntity", "addTag", "callActivity",
        CopyContentHandler.HANDLER_NAME, CreateVersionHandler.HANDLER_NAME, SavePropertiesHandler.HANDLER_NAME,
        SaveDiagramHandler.HANDLER_NAME, RetireActiveVersionsHandler.HANDLER_NAME,
        CheckValidHandler.HANDLER_NAME);

    private final SlingContext context = new SlingContextBuilder(ResourceResolverType.JCR_OAK)
        .plugin(WorkflowPlugins.ENGINE)
        .build();

    private ShippedWorkflows shipped;

    private InstalledWorkflows installed;

    private int targets;

    @BeforeEach
    void setUp() throws IOException, RepositoryException
    {
        this.shipped = ShippedWorkflows.of(SystemWorkflowDefinitionsTest.class);
        this.installed = this.shipped.installIn(this.context);
    }

    @Test
    void everyDefinitionIsActiveReachableAdministrativeAndPerformable()
    {
        assertEquals(10, this.shipped.names().size());
        for (final String name : this.shipped.names()) {
            assertEquals(List.of("active"),
                this.shipped.firstVersion(name).getJsonArray("tags").getValuesAs(JsonString::getString), name);
            assertTrue(BOUND_TYPES.contains(this.shipped.targetType(name)), name);
            assertEquals(List.of("iap-administrators"), this.shipped.performers(name), name);
            assertTrue(HANDLERS.containsAll(this.shipped.handlers(name)), name);
        }
    }

    @Test
    void everyShippedVersionCouldRun()
    {
        // The flow nodes are read through their models, which need the type registry to dispatch
        WorkflowFixture.setUp(this.context);
        final List<ValidityCheck> checks = List.of(new StartEventCheck(), new SystemWorkflowTriggerCheck(),
            new SystemWorkflowWaitCheck());
        for (final String name : this.shipped.names()) {
            final Resource version = this.context.resourceResolver().getResource("/SystemWorkflows/" + name + "/v1");
            assertEquals(List.of(), checks.stream()
                .filter(check -> check.appliesTo(version))
                .flatMap(check -> check.check(version).stream())
                .toList(), name);
        }
    }

    @Test
    void aDraftIsEditedTriedOrActivated() throws WorkflowException, PersistenceException
    {
        assertEquals("saveWorkflowDiagram", answering(VERSION, "save", "draft"));
        assertEquals("saveWorkflowVersion", answering(VERSION, "saveProperties", "draft"));
        assertEquals("startWorkflowVersionTrial", answering(VERSION, "startTrial", "draft"));
        assertEquals("activateWorkflowVersion", answering(VERSION, "activate", "draft"));
        assertNull(answering(VERSION, "returnToDraft", "draft"));
        assertNull(answering(VERSION, "retire", "draft"));
    }

    @Test
    void aTrialIsActivatedOrReturnedToDraft() throws WorkflowException, PersistenceException
    {
        assertEquals("activateWorkflowVersion", answering(VERSION, "activate", "trial"));
        assertEquals("returnWorkflowVersionToDraft", answering(VERSION, "returnToDraft", "trial"));
        // Frozen like anything past drafting
        assertNull(answering(VERSION, "save", "trial"));
        assertNull(answering(VERSION, "saveProperties", "trial"));
        assertNull(answering(VERSION, "startTrial", "trial"));
        assertNull(answering(VERSION, "retire", "trial"));
    }

    @Test
    void anActiveVersionIsRetired() throws WorkflowException, PersistenceException
    {
        assertEquals("retireWorkflowVersion", answering(VERSION, "retire", "active"));
        assertNull(answering(VERSION, "activate", "active"));
        assertNull(answering(VERSION, "save", "active"));
        assertNull(answering(VERSION, "saveProperties", "active"));
        assertNull(answering(VERSION, "returnToDraft", "active"));
    }

    @Test
    void theVersionThatActivatesOthersIsNeverOfferedRetirement() throws WorkflowException
    {
        // Retired, it would leave nothing able to activate anything, itself included; activating another version
        // replaces it instead
        final Resource activator =
            this.context.resourceResolver().getResource("/SystemWorkflows/activateWorkflowVersion/v1");
        assertNull(this.installed.answering(activator, "retire"));
    }

    @Test
    void aRetiredVersionIsReactivated() throws WorkflowException, PersistenceException
    {
        assertEquals("activateWorkflowVersion", answering(VERSION, "activate", "retired"));
        assertNull(answering(VERSION, "retire", "retired"));
        assertNull(answering(VERSION, "save", "retired"));
        assertNull(answering(VERSION, "saveProperties", "retired"));
    }

    @Test
    void aVersionInNoLifecycleIsNeitherEditedNorRun() throws WorkflowException, PersistenceException
    {
        // Copying it into a new draft of its workflow is the only way left to carry it forward
        assertNull(answering(VERSION, "activate"));
        assertNull(answering(VERSION, "save"));
    }

    @Test
    void aWorkflowIsCreatedRenamedAndGivenVersions() throws WorkflowException, PersistenceException
    {
        assertEquals("createWorkflow", answering("wf/WorkflowsHomepage", "create"));
        assertEquals("createSystemWorkflow", answering("wf/SystemWorkflowsHomepage", "create"));
        assertEquals("saveWorkflow", answering(DEFINITION, "save"));
        assertEquals("createWorkflowVersion", answering(DEFINITION, "createVersion"));
    }

    /**
     * The shipped workflow that would take an event aimed at new content of a type, carrying the given tags.
     *
     * @param type the content's resource type
     * @param event the event
     * @param tags the tags placed on the content itself
     * @return the name of the definition the engine finds, or {@code null} if none takes the event
     * @throws WorkflowException if several definitions take the event
     * @throws PersistenceException if the content cannot be committed
     */
    private String answering(final String type, final String event, final String... tags)
        throws WorkflowException, PersistenceException
    {
        final Resource target = this.context.create().resource("/content/target" + this.targets++,
            Map.of("sling:resourceType", type, "tags", tags));
        // The engine reads through a session of its own, which sees committed content only
        this.context.resourceResolver().commit();
        return this.installed.answering(target, event);
    }
}
