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
package io.uhndata.iap.schemas.editing.internal.handlers;

import java.io.ByteArrayInputStream;
import java.util.Map;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.schemas.editing.internal.SchemaFixture;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link RemoveTemplateHandler}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class RemoveTemplateHandlerTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final RemoveTemplateHandler handler = new RemoveTemplateHandler();

    private SchemaFixture fixture;

    private Resource letter;

    @BeforeEach
    void setUp() throws PersistenceException
    {
        this.fixture = new SchemaFixture(this.context);
        final Resource version = this.fixture.version(this.fixture.schema("study"), "v1", "draft");
        this.letter = this.fixture.create(version.getPath(), "letter", "sch:DocumentRequirement",
            Map.of("label", "Decision letter"), "draft");
        file(DocumentRequirement.TEMPLATE_CHILD);
        file(DocumentRequirement.GENERATION_TEMPLATE_CHILD);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(RemoveTemplateHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void removesTheFileTheActivityNamesAndLeavesTheOther() throws WorkflowException, PersistenceException
    {
        this.handler.execute(task(this.letter, Map.of(), DocumentRequirement.GENERATION_TEMPLATE_CHILD));

        assertNull(this.letter.getChild(DocumentRequirement.GENERATION_TEMPLATE_CHILD));
        assertNotNull(this.letter.getChild(DocumentRequirement.TEMPLATE_CHILD));
    }

    @Test
    void onlyEverRemovesWhateverTheEventCarries() throws WorkflowException, PersistenceException
    {
        // Content that a replacing step would have written in its place, past the checks of an upload
        final Map<String, Object> payload = Map.of("content", "{\"jcr:primaryType\": \"nt:file\"}");

        this.handler.execute(task(this.letter, payload, DocumentRequirement.TEMPLATE_CHILD));

        assertNull(this.letter.getChild(DocumentRequirement.TEMPLATE_CHILD));
    }

    @Test
    void hasNothingToDoWhenTheFileIsAlreadyGone() throws WorkflowException, PersistenceException
    {
        this.handler.execute(task(this.letter, Map.of(), DocumentRequirement.TEMPLATE_CHILD));

        this.handler.execute(task(this.letter, Map.of(), DocumentRequirement.TEMPLATE_CHILD));

        assertNull(this.letter.getChild(DocumentRequirement.TEMPLATE_CHILD));
    }

    @Test
    void anActivityNamingAnythingElseIsADefinitionError()
    {
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(task(this.letter, Map.of(), "jcr:content")));
        assertNotNull(this.letter.getChild(DocumentRequirement.TEMPLATE_CHILD));
    }

    @Test
    void refusesATargetThatIsNotADocumentRequirement()
    {
        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(
            task(this.letter.getParent(), Map.of(), DocumentRequirement.TEMPLATE_CHILD)));
    }

    private void file(final String child) throws PersistenceException
    {
        final ResourceResolver resolver = this.context.resourceResolver();
        final Resource file = resolver.create(this.letter, child, Map.of("jcr:primaryType", "nt:file"));
        resolver.create(file, "jcr:content", Map.of("jcr:primaryType", "nt:resource",
            "jcr:mimeType", "application/pdf", "jcr:data", new ByteArrayInputStream(new byte[] { 1 })));
        resolver.commit();
    }

    private static RecordingTaskContext task(final Resource target, final Map<String, Object> payload,
        final String child)
    {
        final Activity activity = Mockito.mock(Activity.class);
        Mockito.when(activity.getPath()).thenReturn("/SystemWorkflows/removeSchemaTemplate/v1/remove");
        Mockito.when(activity.get(SetTemplateHandler.CHILD_PARAMETER)).thenReturn(child);
        return RecordingTaskContext.aimedAt(target).forEvent(RemoveTemplateHandler.HANDLER_NAME, payload)
            .performing(activity).build();
    }
}
