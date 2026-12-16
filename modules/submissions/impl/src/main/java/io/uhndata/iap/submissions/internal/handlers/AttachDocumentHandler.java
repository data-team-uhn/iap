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

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.UploadTypes;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.EventAttachment;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The service task that attaches an uploaded file to the document requirement it answers. Each upload adds a version
 * to the requirement's document.
 *
 * <p>What a submitter may attach, and when, is decided here, not by an ACL. The rule is the one saving answers
 * follows: only the person who raised the request, and only while it is open to changes.</p>
 *
 * <p>The type is checked before the content is read, and it is the type the caller claims. Nothing here checks
 * that the bytes are of that type.</p>
 *
 * <p>A {@link DocumentRequirement#isGenerated() generated} document takes an upload too: the submitter may replace
 * what {@link GenerateDocumentHandler} filled in with a version of their own, which becomes its newest version.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class AttachDocumentHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "attachDocument";

    /** The payload entry naming the requirement the file answers. */
    static final String REQUIREMENT_PARAMETER = "requirement";

    /** The payload entry carrying the file itself. */
    static final String FILE_PARAMETER = "file";

    /**
     * The largest file taken. The browser checks against its own copy, {@code MAX_FILE_SIZE} in frontend-commons'
     * {@code fileValidation.ts}.
     */
    static final long MAX_FILE_BYTES = 50L * 1024 * 1024;

    private static final long BYTES_PER_MEGABYTE = 1024L * 1024;

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource target = context.getTarget();
        final Submission submission = SubmissionHost.read(target, HANDLER_NAME);
        SaveAnswersHandler.checkMayEdit(submission, context.getActor());

        final EventAttachment file = Payloads.attachment(context.getEvent(), FILE_PARAMETER);
        if (file == null) {
            throw new InvalidPayloadException("No file was uploaded");
        }
        final DocumentRequirement requirement = requirement(submission, context);
        final String mimeType = UploadTypes.of(file.getMimeType(), file.getFileName());
        checkAcceptedType(requirement, mimeType);
        checkSize(file);

        VersioningUtils.checkOut(target);
        final ResourceResolver resolver = context.getResourceResolver();
        final Resource document = StoredDocuments.findOrCreateDocument(target, submission, requirement,
            Objects.requireNonNullElse(file.getFileName(), "Attachment"), resolver);
        // The type the file is served back with
        StoredDocuments.write(StoredDocuments.addVersion(document, resolver), StoredDocuments.UPLOADED_FILE_NODE,
            openStream(file), Objects.requireNonNullElse(mimeType, UploadTypes.GENERIC_TYPE));
        context.recordRole(document, "attached a document to " + requirement.getLabel());
    }

    private static InputStream openStream(final EventAttachment file) throws PersistenceException
    {
        try {
            return file.openStream();
        } catch (final IOException e) {
            throw new PersistenceException("Could not store the uploaded file", e);
        }
    }

    /**
     * The requirement the file answers. It is looked up among the requirements of this submission's own schema
     * version, so a path into another schema is refused.
     *
     * @param submission the submission being attached to
     * @param context the executing task's context
     * @return the requirement
     * @throws InvalidPayloadException when the event names no requirement, or names one this submission is not asked
     */
    private DocumentRequirement requirement(final Submission submission, final WorkflowTaskContext context)
        throws InvalidPayloadException
    {
        final String named = Payloads.requireText(context.getEvent(), REQUIREMENT_PARAMETER,
            "The upload does not say which requirement it answers");
        return findRequirement(submission, named)
            // One whose condition does not hold is not asked, and the form does not offer it
            .filter(submission::isApplicable)
            .orElseThrow(() -> new InvalidPayloadException(
                "There is no document requirement " + named + " in this request"));
    }

    /**
     * The document requirement of the submission's own schema version that a caller names, by path or by name.
     *
     * @param submission the submission
     * @param named the requirement's absolute path or node name, as the caller sent it
     * @return the requirement; empty when the schema version has no such document requirement
     */
    static Optional<DocumentRequirement> findRequirement(final Submission submission, final String named)
    {
        return submission.getSchemaVersion().getRequirements().stream()
            .filter(DocumentRequirement.class::isInstance)
            .map(DocumentRequirement.class::cast)
            .filter(candidate -> candidate.getPath().equals(named) || candidate.getName().equals(named))
            .findFirst();
    }

    /**
     * Refuses a file of a type the requirement does not accept.
     *
     * @param requirement the requirement being fulfilled
     * @param mimeType the upload's type, as {@link UploadTypes} reads it
     * @throws InvalidPayloadException when the type is not among the accepted ones
     */
    private void checkAcceptedType(final DocumentRequirement requirement, final String mimeType)
        throws InvalidPayloadException
    {
        final List<String> accepted = requirement.getAcceptedFileTypes();
        // A requirement that lists no type accepts any
        if (accepted.isEmpty()) {
            return;
        }
        if (accepted.stream().noneMatch(type -> type.equalsIgnoreCase(mimeType))) {
            throw new InvalidPayloadException("A " + Objects.requireNonNullElse(mimeType, "file with no declared type")
                + " is not accepted here; " + requirement.getLabel() + " takes " + String.join(", ", accepted));
        }
    }

    /**
     * Refuses a file larger than {@link #MAX_FILE_BYTES}, before its content is opened.
     *
     * @param file the uploaded file
     * @throws InvalidPayloadException when the file is too large
     */
    private static void checkSize(final EventAttachment file) throws InvalidPayloadException
    {
        if (file.getSize() > MAX_FILE_BYTES) {
            // Rounded up, so a file just over the limit does not read as being at it
            throw new InvalidPayloadException("That file is " + (file.getSize()
                + BYTES_PER_MEGABYTE - 1) / BYTES_PER_MEGABYTE
                + " MB, and the limit is " + MAX_FILE_BYTES / BYTES_PER_MEGABYTE + " MB");
        }
    }
}
