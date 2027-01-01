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
import io.uhndata.iap.tags.testing.PropertyTagging;
import io.uhndata.iap.workflows.models.WorkflowVersion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private static final String WORKFLOW_ID = "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345";

    private static final String DOSSIER_TYPE_ID = "0d0551e7-7a9e-4b5c-8d1e-2f3a4b5c6d7e";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, Entity.class, EntityPart.class,
            FormRequirement.class, DocumentRequirement.class, ApprovalRequirement.class,
            Schema.class, SchemaVersion.class, WorkflowVersion.class);
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(SchemaVersion.class));
    }

    @Test
    void exposesSchemaVersionProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0", Map.of(
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE,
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
            SLING_RESOURCE_TYPE, Schema.RESOURCE_TYPE, "title", "Owning schema"));
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);

        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertEquals("Owning schema", version.getSchema().getTitle());
        assertEquals("Owning schema", version.requireSchema().getTitle());
    }

    @Test
    void hasNoSchemaWhenStoredOutsideOne()
    {
        final Resource resource = this.context.create().resource("/loose",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);

        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertNull(version.getSchema());
        assertThrows(NullPointerException.class, version::requireSchema);
    }

    @Test
    void resolvesItsDossierType()
        throws RepositoryException
    {
        this.context.addModelsForClasses(DossierType.class);
        this.context.create().resource("/DossierTypes/study", Map.of(
            SLING_RESOURCE_TYPE, DossierType.RESOURCE_TYPE, "label", "Study"));
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/DossierTypes/study");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(DOSSIER_TYPE_ID)).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource("/Schemas/schema/1.0", Map.of(
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "dossierType", DOSSIER_TYPE_ID));

        assertEquals("Study", resource.adaptTo(SchemaVersion.class).getDossierType().getLabel());
    }

    @Test
    void hasNoDossierTypeUnlessItNamesOne()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);

        assertNull(resource.adaptTo(SchemaVersion.class).getDossierType());
    }

    @Test
    void isActiveOnlyWhileItCarriesTheTag()
    {
        PropertyTagging.installIn(this.context);
        final Resource active = this.context.create().resource("/Schemas/schema/v1", Map.of(
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "tags", new String[] {"active"}));
        final Resource draft = this.context.create().resource("/Schemas/schema/v2", Map.of(
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "tags", new String[] {"draft"}));

        assertTrue(active.adaptTo(SchemaVersion.class).isActive());
        assertFalse(draft.adaptTo(SchemaVersion.class).isActive());
    }

    @Test
    void isNotActiveWhenItsTagsCannotBeRead()
    {
        // No tagging is installed, so nothing adapts to Taggable
        final Resource resource = this.context.create().resource("/Schemas/schema/v1", Map.of(
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "tags", new String[] {"active"}));

        assertFalse(resource.adaptTo(SchemaVersion.class).isActive());
    }

    @Test
    void resolvesTheWorkflowReference()
        throws RepositoryException
    {
        this.context.create().resource("/Workflows/review/1.0", Map.of(
            SLING_RESOURCE_TYPE, WorkflowVersion.RESOURCE_TYPE, "version", "1.0"));
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/Workflows/review/1.0");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(WORKFLOW_ID)).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource("/Schemas/schema/1.0", Map.of(
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0", "workflow", WORKFLOW_ID));
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertNotNull(version.getWorkflow());
        assertEquals("1.0", version.getWorkflow().getVersion());
    }

    @Test
    void toleratesMissingOptionalProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/bare",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertNotNull(version);
        assertNull(version.getVersion());
        assertNull(version.getWorkflow());
    }

    @Test
    void listsRequirementsGenericallyAndByType()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form", Map.of(
            SLING_RESOURCE_TYPE, FormRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/consent", Map.of(
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/reb", Map.of(
            SLING_RESOURCE_TYPE, ApprovalRequirement.RESOURCE_TYPE,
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
    void namesAnApprovalRequirementAndNothingElse()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/consent", Map.of(
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.context.create().resource("/Schemas/schema/1.0/reb", Map.of(
            SLING_RESOURCE_TYPE, ApprovalRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        final SchemaVersion version = resource.adaptTo(SchemaVersion.class);

        assertEquals("reb", version.getApprovalRequirement("reb").getName());
        assertNull(version.getApprovalRequirement("consent"));
        assertNull(version.getApprovalRequirement("missing"));
    }

    @Test
    void isOpenWhileItIsActiveAndNeitherItNorItsSchemaIsRetired()
    {
        PropertyTagging.installIn(this.context);
        this.tagged("/Schemas/open", Schema.RESOURCE_TYPE);
        this.tagged("/Schemas/closed", Schema.RESOURCE_TYPE, "retired");

        final SchemaVersion active = this.tagged("/Schemas/open/v2", SchemaVersion.RESOURCE_TYPE, "active");
        assertTrue(active.isOpen());
        assertFalse(active.isRetired());
        final SchemaVersion draft = this.tagged("/Schemas/open/v3", SchemaVersion.RESOURCE_TYPE, "draft");
        assertFalse(draft.isOpen());
        assertFalse(draft.isRetired());
        final SchemaVersion retired = this.tagged("/Schemas/open/v1", SchemaVersion.RESOURCE_TYPE, "retired");
        assertFalse(retired.isOpen());
        assertTrue(retired.isRetired());
        // A retired schema closes its versions without changing them
        final SchemaVersion closed = this.tagged("/Schemas/closed/v1", SchemaVersion.RESOURCE_TYPE, "active");
        assertFalse(closed.isOpen());
        assertTrue(closed.isRetired());
    }

    @Test
    void isPublishedOnceActivatedWhateverItsSchema()
    {
        PropertyTagging.installIn(this.context);
        this.tagged("/Schemas/closed", Schema.RESOURCE_TYPE, "retired");

        assertTrue(this.tagged("/Schemas/closed/v1", SchemaVersion.RESOURCE_TYPE, "retired").isPublished());
        assertTrue(this.tagged("/Schemas/closed/v2", SchemaVersion.RESOURCE_TYPE, "active").isPublished());
        assertFalse(this.tagged("/Schemas/closed/v3", SchemaVersion.RESOURCE_TYPE, "draft").isPublished());
    }

    @Test
    void isNotOpenOutsideASchema()
    {
        PropertyTagging.installIn(this.context);

        final SchemaVersion loose = this.tagged("/loose", SchemaVersion.RESOURCE_TYPE, "active");

        assertFalse(loose.isOpen());
        assertFalse(loose.isRetired());
    }

    @Test
    void listsItsPartsAtAnyDepth()
    {
        final Resource version = this.context.create().resource("/Schemas/schema/v1",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
        this.part("/form", FormRequirement.RESOURCE_TYPE);
        this.part("/form/details", Section.RESOURCE_TYPE);
        this.part("/form/details/arms", Question.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/v1/form/details/arms/two", SLING_RESOURCE_TYPE,
            AnswerOption.RESOURCE_TYPE);
        this.part("/consent", DocumentRequirement.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/v1/link:links", SLING_RESOURCE_TYPE, "link/Links");

        final List<SchemaPart> parts = version.adaptTo(SchemaVersion.class).getParts();

        assertEquals(List.of("form", "details", "arms", "consent"), parts.stream().map(SchemaPart::getName).toList());
        // Each is read as the model of its own type
        assertEquals(List.of(FormRequirement.class, Section.class, Question.class, DocumentRequirement.class),
            parts.stream().map(Object::getClass).toList());
    }

    private void part(final String path, final String type)
    {
        this.context.create().resource("/Schemas/schema/v1" + path, Map.of(
            SLING_RESOURCE_TYPE, type, "sling:resourceSuperType", SchemaPart.RESOURCE_TYPE));
    }

    /** Creates content with tags, read as a schema version whether it is one or not. */
    private SchemaVersion tagged(final String path, final String type, final String... tags)
    {
        return this.context.create().resource(path, Map.of(SLING_RESOURCE_TYPE, type, "tags", tags))
            .adaptTo(SchemaVersion.class);
    }
}
