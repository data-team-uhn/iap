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
package io.uhndata.iap.submissions.models;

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
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.SectionRequirement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Document}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DocumentTest
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, Document.class, DocumentRequirement.class,
            DocumentVersion.class, File.class, Section.class, SectionRequirement.class);
    }

    @Test
    void exposesItsIdentifier()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/identified", Map.of(
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE,
            "jcr:uuid", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));

        assertEquals("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345", resource.adaptTo(Document.class).getIdentifier());
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(Document.class));
    }

    @Test
    void exposesDocumentProperties()
        throws RepositoryException
    {
        this.context.create().resource("/Schemas/schema/1.0/consent",
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE, "label", "Signed consent form");
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/Schemas/schema/1.0/consent");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345")).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource("/Submissions/submission/consent", Map.of(
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE,
            "title", "Signed consent",
            "description", "Patient consent form",
            "fulfills", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));
        final Document document = resource.adaptTo(Document.class);

        assertEquals("Signed consent", document.getTitle());
        assertEquals("Patient consent form", document.getDescription());
        assertEquals(DocumentRequirement.class, document.getFulfills().getClass());
        assertEquals("Signed consent form", document.getFulfills().getLabel());
    }

    @Test
    void fulfilsOnlyTheRequirementItPointsAt()
        throws RepositoryException
    {
        final Resource consent = this.context.create().resource("/Schemas/schema/1.0/consent",
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE);
        final Resource protocol = this.context.create().resource("/Schemas/schema/1.0/protocol",
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE);
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn(consent.getPath());
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345")).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Document document = this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE, "fulfills", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345")
            .adaptTo(Document.class);

        assertTrue(document.isFulfilling(consent.adaptTo(DocumentRequirement.class)));
        assertFalse(document.isFulfilling(protocol.adaptTo(DocumentRequirement.class)));
    }

    @Test
    void fulfilsNothingWhenItPointsNowhere()
    {
        final Resource consent = this.context.create().resource("/Schemas/schema/1.0/consent",
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE);
        final Document document = this.context.create().resource("/Submissions/submission/stray",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE).adaptTo(Document.class);

        assertFalse(document.isFulfilling(consent.adaptTo(DocumentRequirement.class)));
    }

    @Test
    void listsVersionsOldestFirst()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/consent/v0",
            SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/consent/v1",
            SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        // The uploads live under a version, so a file directly under the document is not one of them
        this.context.create().resource("/Submissions/submission/consent/stray",
            SLING_RESOURCE_TYPE, "nt:file");
        final Document document = resource.adaptTo(Document.class);

        final List<DocumentVersion> versions = document.getVersions();

        assertEquals(2, versions.size());
        assertEquals("v0", versions.get(0).getName());
        assertEquals("v1", versions.get(1).getName());
    }

    @Test
    void namesTheNewestVersionAsTheCurrentOne()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/consent/v0",
            SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/consent/v1",
            SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        final Document document = resource.adaptTo(Document.class);

        assertEquals("v1", document.getCurrentVersion().getName());
    }

    @Test
    void hasNoVersionsBeforeAnythingIsUploaded()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/empty",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        final Document document = resource.adaptTo(Document.class);

        assertTrue(document.getVersions().isEmpty());
        assertNull(document.getCurrentVersion());
    }

    @Test
    void readsTheFileOfTheCurrentRevision()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        for (final String version : List.of("v1", "v2")) {
            final String path = "/Submissions/submission/consent/" + version;
            this.context.create().resource(path, SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
            this.context.create().resource(path + "/file", SLING_RESOURCE_TYPE, File.RESOURCE_TYPE);
            this.context.create().resource(path + "/file/uploadedFile", SLING_RESOURCE_TYPE, "nt/file");
        }

        assertEquals("/Submissions/submission/consent/v2/file/uploadedFile",
            resource.adaptTo(Document.class).getCurrentFile().getPath());
    }

    @Test
    void hasNoFileBeforeAnythingIsUploaded()
    {
        assertNull(this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE).adaptTo(Document.class).getCurrentFile());
    }

    @Test
    void isNotAttachedWhileEmpty()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/empty",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);

        assertFalse(resource.adaptTo(Document.class).isAttached());
    }

    @Test
    void isAttachedOnceAVersionHoldsTheUpload()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/consent",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/consent/v0",
            SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);

        assertTrue(resource.adaptTo(Document.class).isAttached());
    }

    @Test
    void readsASectionFromTheCurrentRevisionOnly() throws RepositoryException
    {
        final String funding = "/Schemas/study/1.0/protocol/funding";
        final String fundingId = "0b2c4a1e-5f6d-4e7a-9b8c-1d2e3f405162";
        final SectionRequirement requirement = this.context.create().resource(funding,
            SLING_RESOURCE_TYPE, SectionRequirement.RESOURCE_TYPE).adaptTo(SectionRequirement.class);
        final Session session = Mockito.mock(Session.class);
        final Node node = Mockito.mock(Node.class);
        Mockito.when(node.getPath()).thenReturn(funding);
        Mockito.when(session.getNodeByIdentifier(fundingId)).thenReturn(node);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
        final String protocol = "/Submissions/submission/protocol";
        final Resource resource = this.context.create().resource(protocol,
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE);
        this.context.create().resource(protocol + "/v1", SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        this.context.create().resource(protocol + "/v1/funding",
            SLING_RESOURCE_TYPE, Section.RESOURCE_TYPE, "fulfills", fundingId);
        this.context.create().resource(protocol + "/v2", SLING_RESOURCE_TYPE, DocumentVersion.RESOURCE_TYPE);
        final Document document = resource.adaptTo(Document.class);

        // The replacement has not been searched yet, so the old revision's answer does not count
        assertNull(document.getSection(requirement));

        this.context.create().resource(protocol + "/v2/funding",
            SLING_RESOURCE_TYPE, Section.RESOURCE_TYPE, "fulfills", fundingId);

        assertEquals(protocol + "/v2/funding", document.getSection(requirement).getPath());
    }

    @Test
    void hasNoSectionsBeforeAnythingIsUploaded()
    {
        final SectionRequirement requirement = this.context.create().resource("/Schemas/study/1.0/protocol/funding",
            SLING_RESOURCE_TYPE, SectionRequirement.RESOURCE_TYPE).adaptTo(SectionRequirement.class);
        final Document document = this.context.create().resource("/Submissions/submission/empty",
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE).adaptTo(Document.class);

        assertNull(document.getSection(requirement));
    }
}
