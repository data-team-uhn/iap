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
package io.uhndata.iap.extraction.internal;

import java.io.IOException;
import java.io.InputStream;
import java.util.Optional;

import org.apache.jackrabbit.JcrConstants;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.documents.api.ParseService;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.File;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.workflows.api.InvalidStateException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The service task that sends a submission's uploads to be parsed. Each latest upload that still needs a parse is
 * copied to the shared volume and queued, and the submission is marked as being read. Every upload is parsed unless
 * its requirement skips parsing, and none is when nothing reads a document that applies
 * ({@link Submission#getReadDocumentNames}). It refuses when nothing was uploaded. The checks and the answers
 * come later, through the {@code documentParsed} system workflow and the jobs it starts. When every upload is parsed
 * already, no parse ends, so it starts the checks still to be made itself. The {@code retryParse} workflow runs it,
 * and so may an intake workflow, as a step.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class ParseDocumentsHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "parseDocuments";

    /** Where a file may keep its original name; the upload handler puts that name on the document's title instead. */
    static final String FILE_NAME_PROPERTY = "fileName";

    /** Where a file records the id of its parse job. */
    static final String PARSE_JOB_ID_PROPERTY = "parseJobId";

    /** Where a file records the path of its upload copy on the shared volume. */
    static final String SHARED_PATH_PROPERTY = "sharedPath";

    private static final Logger LOGGER = LoggerFactory.getLogger(ParseDocumentsHandler.class);

    @Reference
    private ParseService parseService;

    @Reference
    private ReadingRequests requests;

    @Reference
    private DecisionChain chain;

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource target = context.getTarget();
        final Submission submission = SubmissionFiles.getSubmission(target);
        SubmitterAccess.checkMayChange(submission, context.getActor());
        // Parsing again would start a reading a rejected request must not have
        this.requests.checkNotRejected(submission);
        if (submission.getReadDocumentNames().isEmpty()) {
            // A reading started now could only fail with "nothing is set up"
            LOGGER.info("Nothing reads the documents of {}, so none is parsed", target.getPath());
            return;
        }
        if (SubmissionFiles.getCurrentFiles(submission).isEmpty()) {
            throw new InvalidStateException(SubmissionFiles.NO_DOCUMENT_MESSAGE);
        }
        int queued = 0;
        for (final File file : SubmissionFiles.getFilesToParse(submission)) {
            // Send only an upload never sent, or one whose parse failed: a failure is usually the daemon being
            // down, not the document. One queued, parsing or parsed is left alone.
            final String status = file.getParseStatus();
            if (status != null && !ParsePropertyNames.STATUS_FAILED.equals(status)) {
                continue;
            }
            final Resource resource = context.getResourceResolver().getResource(file.getPath());
            if (resource != null && queue(resource, file)) {
                queued++;
            }
        }
        if (queued > 0) {
            ExtractionStatus.startReading(target);
            LOGGER.info("Reading started: submission={} parsesQueued={}", target.getPath(), queued);
        } else if (isReadyToCheck(target, submission)) {
            // No parse will end and start the checks, so they start here
            this.requests.queue(context, DecisionJobConsumer.JOB_TOPIC);
            LOGGER.info("Reading started: submission={} step=checks", target.getPath());
        }
    }

    /**
     * Whether the checks can start now: one is still to be made, no reading runs, and every upload is parsed.
     */
    private boolean isReadyToCheck(final Resource target, final Submission submission)
    {
        return !ExtractionStatus.isRunning(target) && !this.chain.getPendingDecisions(submission).isEmpty()
            && SubmissionFiles.getFilesToParse(submission).stream()
                .allMatch(file -> ParsePropertyNames.STATUS_COMPLETED.equals(file.getParseStatus()));
    }

    /**
     * Copies one upload to the shared volume, queues its parse, and records the job on the file.
     *
     * <p>This is the one step of the reading that acts outside the engine's transaction: the copy and the job
     * node are written before the walk that asked for them commits. That order is on purpose, since the job node
     * must be visible to the job consumer before the Sling job is queued. It is also why a failed queue deletes
     * the copy here, instead of leaving it for a sweep that may never find it.</p>
     *
     * @return {@code false} when the file holds no upload to parse
     */
    private boolean queue(final Resource resource, final File file) throws PersistenceException
    {
        final Resource uploaded = file.getUploadedFile();
        final Resource content = uploaded == null ? null : uploaded.getChild(JcrConstants.JCR_CONTENT);
        final InputStream bytes =
            content == null ? null : content.getValueMap().get(JcrConstants.JCR_DATA, InputStream.class);
        if (bytes == null) {
            LOGGER.warn("{} holds no upload to parse", file.getPath());
            // An upload with no content is damaged data; without this report it would stay unread silently
            ErrorLogger.logProblem("An uploaded file holds no content to parse",
                ErrorContext.of(ParseDocumentsHandler.class, "queue").about(file.getPath()));
            return false;
        }
        final ModifiableValueMap properties = resource.adaptTo(ModifiableValueMap.class);
        if (properties == null) {
            throw new PersistenceException("Not allowed to record the parse on " + file.getPath());
        }
        final String name = getUploadName(file);
        String staged = null;
        try (InputStream in = bytes) {
            staged = this.parseService.stage(name, in);
            final String jobId = this.parseService.queue(staged, file.getPath());
            properties.put(ParsePropertyNames.PARSE_STATUS_PROPERTY, ParsePropertyNames.STATUS_QUEUED);
            // The parse is tried again, so the last error no longer applies to this file
            properties.remove(ParsePropertyNames.PARSE_ERROR_PROPERTY);
            properties.put(PARSE_JOB_ID_PROPERTY, jobId);
            properties.put(SHARED_PATH_PROPERTY, staged);
            LOGGER.info("Document sent to be parsed: file={} job={} name={}", file.getPath(), jobId, name);
        } catch (final IOException e) {
            // A copy staged for a parse that was never queued usually has no job node naming it, so no sweep
            // would find it: delete it now. A stage that failed partway returns no path, so nothing is deleted.
            this.parseService.discardStaging(staged);
            throw new PersistenceException("Could not queue the parse of " + file.getPath() + ": " + e.getMessage(),
                e);
        }
        return true;
    }

    /**
     * Returns the name to stage an upload under. Its extension tells the daemon what kind of document it is.
     *
     * @param file the upload
     * @return the file's own {@code fileName}, else the title of its document, or {@code null} when neither is set
     */
    private static String getUploadName(final File file)
    {
        final String own = file.get(FILE_NAME_PROPERTY, String.class);
        if (own != null) {
            return own;
        }
        // The upload handler keeps the uploaded name as the document's title: file, then version, then document
        return Optional.ofNullable(file.getParent()).map(Content::getParent)
            .map(document -> document.as(Document.class)).map(Document::getTitle).orElse(null);
    }
}
