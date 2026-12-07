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
package io.uhndata.iap.schemas.models;

import java.util.List;
import java.util.Map;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.workflows.models.WorkflowVersion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Unit tests for {@link SchemaVersion}, including the properties it inherits from
 * {@link io.uhndata.iap.entities.models.Entity}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SchemaVersionTest
{
    private static final String TYPE = "sling:resourceType";

    private static final String WORKFLOW_ID = "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, Entity.class, EntityPart.class,
            FormRequirement.class, DocumentRequirement.class, ApprovalRequirement.class, Section.class, Question.class,
            Schema.class, SchemaVersion.class, WorkflowVersion.class);
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(SchemaVersion.class));
    }

    @Test
    void exposesSchemaVersionProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0", Map.of(
            TYPE, SchemaVersion.RESOURCE_TYPE,
            "version", "1.0",
            "description", "Initial version"));
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertEquals("1.0", version.getVersion());
        assertEquals("Initial version", version.getDescription());
    }

    @Test
    void findsTheSchemaItBelongsTo()
    {
        this.context.create().resource("/Schemas/schema", Map.of(
            TYPE, Schema.RESOURCE_TYPE, "title", "Owning schema"));
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);

        final Schema schema = resource.adaptTo(SchemaVersion.class).getSchema();

        assertNotNull(schema);
        assertEquals("Owning schema", schema.getTitle());
    }

    @Test
    void hasNoSchemaWhenStoredOutsideOne()
    {
        final Resource resource = this.context.create().resource("/loose",
            TYPE, SchemaVersion.RESOURCE_TYPE);

        assertNull(resource.adaptTo(SchemaVersion.class).getSchema());
    }

    @Test
    void resolvesTheWorkflowReference()
        throws RepositoryException
    {
        this.context.create().resource("/Workflows/review/1.0", Map.of(
            TYPE, WorkflowVersion.RESOURCE_TYPE, "version", "1.0"));
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/Workflows/review/1.0");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(WORKFLOW_ID)).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource("/Schemas/schema/1.0", Map.of(
            TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0", "workflow", WORKFLOW_ID));
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertNotNull(version.getWorkflow());
        assertEquals("1.0", version.getWorkflow().getVersion());
    }

    @Test
    void toleratesMissingOptionalProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/bare",
            TYPE, SchemaVersion.RESOURCE_TYPE);
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertNotNull(version);
        assertNull(version.getVersion());
        assertNull(version.getWorkflow());
    }

    @Test
    void listsRequirementsGenericallyAndByType()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form", Map.of(
            TYPE, FormRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/consent", Map.of(
            TYPE, DocumentRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/reb", Map.of(
            TYPE, ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        final List<Requirement> all = version.getRequirements();
        assertEquals(3, all.size());

        assertEquals(1, version.getFormRequirements().size());
        assertEquals("form", version.getFormRequirements().get(0).getName());
        assertEquals(1, version.getDocumentRequirements().size());
        assertEquals("consent", version.getDocumentRequirements().get(0).getName());
        assertEquals(1, version.getApprovalRequirements().size());
        assertEquals("reb", version.getApprovalRequirements().get(0).getName());
    }

    @Test
    void listsTheQuestionsOfEveryFormThoseInSectionsIncluded()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form", Map.of(
            TYPE, FormRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/form/kind", TYPE, Question.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form/dates", TYPE, Section.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form/dates/inner", TYPE,
            Section.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form/dates/inner/startDate", TYPE,
            Question.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form/dates/endDate", TYPE,
            Question.RESOURCE_TYPE);

        assertEquals(List.of("kind", "endDate", "startDate"), resource.adaptTo(SchemaVersion.class).getQuestions()
            .stream().map(Question::getName).toList());
    }

    @Test
    void declaresWhatASubmissionDerivesFromItsContent()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/submissionFields", Map.of(
            "jcr:primaryType", "sch:SubmissionFields", "title", "$submission.serialNumber", "pi", "$answers.pi",
            "notText", Boolean.TRUE));

        assertEquals(Map.of("title", "$submission.serialNumber", "pi", "$answers.pi"),
            resource.adaptTo(SchemaVersion.class).getSubmissionFields());
    }

    @Test
    void declaresNothingForASubmissionWithoutTheNode()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);

        assertEquals(Map.of(), resource.adaptTo(SchemaVersion.class).getSubmissionFields());
    }

    @Test
    void namesAnApprovalRequirementAndNothingElse()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/consent", Map.of(
            TYPE, DocumentRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/reb", Map.of(
            TYPE, ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertEquals("reb", version.getApprovalRequirement("reb").getName());
        assertNull(version.getApprovalRequirement("consent"));
        assertNull(version.getApprovalRequirement("missing"));
    }
}
