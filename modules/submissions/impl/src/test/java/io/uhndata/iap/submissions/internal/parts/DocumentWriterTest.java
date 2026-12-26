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
package io.uhndata.iap.submissions.internal.parts;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.version.VersionManager;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.DocumentVersion;
import io.uhndata.iap.submissions.models.File;
import io.uhndata.iap.submissions.models.Submission;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link DocumentWriter}. The context is backed by Oak, whose node types the documents must fit.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DocumentWriterTest
{
    private static final String PROTOCOL = DossierFixture.STUDY_VERSION + "/protocol";

    private static final String PDF = "application/pdf";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final DocumentWriter writer = new DocumentWriter();

    private DossierFixture fixture;

    private Resource submission;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = DossierFixture.installIn(this.context);
        this.context.addModelsForClasses(Requirement.class, DocumentRequirement.class, Document.class,
            DocumentVersion.class, File.class);
        this.fixture.referenceable(PROTOCOL, Map.of(DossierFixture.TYPE, DocumentRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE));
        this.submission = new SubmissionRaiser().raise(this.fixture.resource(DossierFixture.SUBMISSIONS), "A study",
            DossierFixture.STUDY_VERSION);
        this.context.resourceResolver().commit();
    }

    @Test
    void createsAnEmptyDocumentFulfillingItsRequirement() throws Exception
    {
        this.writer.createEmpty(this.submission, this.protocol());

        assertTrue(this.onlyDocument().isFulfilling(this.protocol()));
        assertFalse(this.onlyDocument().isAttached());
    }

    @Test
    void attachesAFileToADocumentItCreates() throws Exception
    {
        this.writer.attach(this.submission, this.protocol(), this.upload("protocol.pdf", PDF, "v1"));
        this.context.resourceResolver().commit();

        assertTrue(this.onlyDocument().isFulfilling(this.protocol()));
        assertEquals("protocol.pdf", this.onlyDocument().getTitle());
        assertEquals(List.of("v1 as " + PDF), this.storedFiles());
    }

    @Test
    void attachesAFileToTheDocumentAlreadyThereAsItsNewestVersion() throws Exception
    {
        this.writer.createEmpty(this.submission, this.protocol());

        this.writer.attach(this.submission, this.protocol(), this.upload("draft.pdf", PDF, "v1"));
        this.writer.attach(this.submission, this.protocol(), this.upload("final.pdf", PDF, "v2"));

        assertEquals("final.pdf", this.onlyDocument().getTitle());
        assertEquals(List.of("v1 as " + PDF, "v2 as " + PDF), this.storedFiles());
    }

    @Test
    void namesAndTypesAFileThatComesWithNeither() throws Exception
    {
        this.writer.attach(this.submission, this.protocol(), this.upload(null, null, "v1"));

        assertEquals("Attachment", this.onlyDocument().getTitle());
        assertEquals(List.of("v1 as application/octet-stream"), this.storedFiles());
    }

    @Test
    void checksOutTheSubmissionToCreateADocument() throws Exception
    {
        final VersionManager versions = this.checkIn();

        this.writer.createEmpty(this.submission, this.protocol());

        assertTrue(versions.isCheckedOut(this.submission.getPath()));
    }

    @Test
    void checksOutTheSubmissionToAttachAFile() throws Exception
    {
        final VersionManager versions = this.checkIn();

        this.writer.attach(this.submission, this.protocol(), this.upload("protocol.pdf", PDF, "v1"));

        assertTrue(versions.isCheckedOut(this.submission.getPath()));
    }

    @Test
    void failsOnAFileItCannotStoreInTheWayTheEngineTranslates() throws Exception
    {
        final Binary unreadable = Mockito.mock(Binary.class);
        Mockito.when(unreadable.getStream()).thenThrow(new RepositoryException("gone"));

        final PersistenceException failure = assertThrows(PersistenceException.class, () -> this.writer.attach(
            this.submission, this.protocol(), new Upload("protocol.pdf", PDF, unreadable)));

        assertEquals("Could not store the uploaded file", failure.getMessage());
    }

    /** Checks the submission in, and returns what tells whether it was checked out again. */
    private VersionManager checkIn() throws Exception
    {
        this.submission.adaptTo(Node.class).addMixin("mix:versionable");
        this.context.resourceResolver().commit();
        final VersionManager versions =
            this.context.resourceResolver().adaptTo(Session.class).getWorkspace().getVersionManager();
        versions.checkin(this.submission.getPath());
        return versions;
    }

    private Upload upload(final String name, final String mimeType, final String content) throws Exception
    {
        return new Upload(name, mimeType, this.context.resourceResolver().adaptTo(Session.class).getValueFactory()
            .createBinary(new ByteArrayInputStream(content.getBytes(StandardCharsets.UTF_8))));
    }

    private DocumentRequirement protocol()
    {
        return this.fixture.resource(PROTOCOL).adaptTo(DocumentRequirement.class);
    }

    private Document onlyDocument()
    {
        final List<Document> documents = this.submission.adaptTo(Submission.class).getDocuments();
        assertEquals(1, documents.size());
        return documents.get(0);
    }

    /** What each version of the document holds, oldest first, with its type. */
    private List<String> storedFiles()
    {
        return this.onlyDocument().getVersions().stream()
            .map(version -> version.getFile().getUploadedFile().getChild("jcr:content").getValueMap())
            .map(content -> content.get("jcr:data", String.class) + " as " + content.get("jcr:mimeType", String.class))
            .toList();
    }
}
