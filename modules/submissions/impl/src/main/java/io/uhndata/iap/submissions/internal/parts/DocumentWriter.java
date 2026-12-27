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

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.utils.VersioningUtils;

/**
 * Writes the documents of a submission. A document is a child of its submission, references the requirement it
 * fulfills, and holds one version for each file attached to it. A checked-in submission is checked out before it is
 * written to. Nothing is committed.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = DocumentWriter.class)
public class DocumentWriter
{
    private static final String PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    /** The {@code REFERENCE} property naming the requirement a document fulfills. */
    private static final String FULFILLS_PROPERTY = "fulfills";

    private static final String TITLE_PROPERTY = "title";

    /** The name the node type gives a version's file. */
    private static final String FILE_CHILD = "file";

    /** The name the node type gives the upload inside a file. */
    private static final String UPLOADED_FILE_CHILD = "uploadedFile";

    /**
     * Creates the empty document of a requirement, which waits for a file.
     *
     * @param submission the submission, read through the session that is writing it
     * @param requirement a requirement the submission has no document for
     * @throws PersistenceException when it cannot be written
     */
    public void createEmpty(final Resource submission, final DocumentRequirement requirement)
        throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        create(submission, requirement);
    }

    /**
     * Attaches a file to the document of a requirement, as its newest version. The document is created if the
     * submission has none yet, and takes the upload's title.
     *
     * @param submission the submission, read through the session that is writing it
     * @param requirement the requirement the file answers
     * @param upload the file
     * @return the document
     * @throws PersistenceException when it cannot be written
     */
    public Resource attach(final Resource submission, final DocumentRequirement requirement, final Upload upload)
        throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        final Resource document = findOrCreate(submission, requirement);
        setTitle(document, upload.title());
        addVersion(document, upload);
        return document;
    }

    private static Resource findOrCreate(final Resource submission, final DocumentRequirement requirement)
        throws PersistenceException
    {
        final Document existing =
            Objects.requireNonNull(submission.adaptTo(Submission.class), "Only a submission has documents")
                .findDocumentFor(requirement);
        return existing == null ? create(submission, requirement)
            : Objects.requireNonNull(submission.getResourceResolver().getResource(existing.getPath()),
                "A document the submission lists can be read through the same session");
    }

    private static Resource create(final Resource submission, final DocumentRequirement requirement)
        throws PersistenceException
    {
        // A UUID, since the uploader chooses the title, and two documents may share one
        final Resource document = submission.getResourceResolver().create(submission, UUID.randomUUID().toString(),
            Map.of(PRIMARY_TYPE_PROPERTY, "sub:Document"));
        ReferenceUtils.setReference(document, FULFILLS_PROPERTY, requirement);
        return document;
    }

    private static void setTitle(final Resource document, final String title)
    {
        Objects.requireNonNull(document.adaptTo(ModifiableValueMap.class),
            "The session writing a submission can modify its documents").put(TITLE_PROPERTY, title);
    }

    private static void addVersion(final Resource document, final Upload upload) throws PersistenceException
    {
        final ResourceResolver resolver = document.getResourceResolver();
        // Not named by its number, which is its position among the document's versions and is not stored
        final Resource version = resolver.create(document, UUID.randomUUID().toString(),
            Map.of(PRIMARY_TYPE_PROPERTY, "sub:DocumentVersion"));
        final Resource file = resolver.create(version, FILE_CHILD, Map.of(PRIMARY_TYPE_PROPERTY, "sub:File"));
        store(upload, Objects.requireNonNull(file.adaptTo(Node.class),
            "A freshly created file is always backed by a JCR node"));
    }

    /** Stores a file as the {@code uploadedFile} of a {@code sub:File}, with the type it is served back with. */
    private static void store(final Upload upload, final Node file) throws PersistenceException
    {
        try {
            final Node content = file.addNode(UPLOADED_FILE_CHILD, "nt:file").addNode("jcr:content", "nt:resource");
            content.setProperty("jcr:data", upload.content());
            content.setProperty("jcr:mimeType", upload.mimeType());
        } catch (final RepositoryException e) {
            throw new PersistenceException("Could not store the uploaded file", e);
        }
    }
}
