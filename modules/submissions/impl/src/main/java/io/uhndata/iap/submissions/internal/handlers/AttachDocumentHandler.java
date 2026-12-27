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
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import javax.jcr.Binary;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.submissions.internal.parts.DocumentWriter;
import io.uhndata.iap.submissions.internal.parts.Upload;
import io.uhndata.iap.submissions.models.Submission;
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

    /**
     * Types a browser may not know and send untyped, by the extension that names them. The browser checks against
     * its own copy, {@code MIME_TYPE_BY_EXTENSION} in frontend-commons' {@code fileValidation.ts}.
     */
    private static final Map<String, String> TYPE_BY_EXTENSION = Map.of(
        "pdf", "application/pdf",
        "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "doc", "application/msword");

    private final DocumentWriter writer;

    /**
     * Builds the handler.
     *
     * @param writer stores the file
     */
    @Activate
    public AttachDocumentHandler(@Reference final DocumentWriter writer)
    {
        this.writer = writer;
    }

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
        final String mimeType = getMimeType(file);
        checkAcceptedType(requirement, mimeType);
        checkSize(file);

        final Resource document = this.writer.attach(target, requirement,
            new Upload(file.getFileName(), mimeType, read(file, context.getResourceResolver())));
        context.recordRole(document, "attached a document to " + requirement.getLabel());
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
     * The upload's type, lower-case and without parameters. Where the caller sent no type or only the generic one,
     * the file's extension decides, since browsers often do not know the Office types.
     *
     * @param file the uploaded file
     * @return the media type; {@code null} when none was sent and the extension is not a known one
     */
    private static String getMimeType(final EventAttachment file)
    {
        final String declared = Objects.toString(file.getMimeType(), "").split(";", 2)[0].trim()
            .toLowerCase(Locale.ROOT);
        if (!declared.isEmpty() && !Upload.UNKNOWN_TYPE.equals(declared)) {
            return declared;
        }
        final String name = Objects.requireNonNullElse(file.getFileName(), "");
        // A name with no dot has no extension: a file called "pdf" is not a PDF
        final int dot = name.lastIndexOf('.');
        final String extension = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
        return TYPE_BY_EXTENSION.getOrDefault(extension, declared.isEmpty() ? null : declared);
    }

    /**
     * Refuses a file of a type the requirement does not accept.
     *
     * @param requirement the requirement being fulfilled
     * @param mimeType the upload's type, as {@link #getMimeType} reads it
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

    /**
     * Reads the uploaded bytes into the repository's own storage. The content is streamed, not held in memory.
     *
     * @param file the uploaded file
     * @param resolver the resolver of the session that stores the file
     * @return the bytes, not yet part of any node
     * @throws PersistenceException when they cannot be read
     */
    private static Binary read(final EventAttachment file, final ResourceResolver resolver) throws PersistenceException
    {
        final Session session =
            Objects.requireNonNull(resolver.adaptTo(Session.class), "The engine writes through a JCR session");
        try (InputStream content = file.openStream()) {
            return session.getValueFactory().createBinary(content);
        } catch (final RepositoryException | IOException e) {
            throw new PersistenceException("Could not read the uploaded file", e);
        }
    }
}
