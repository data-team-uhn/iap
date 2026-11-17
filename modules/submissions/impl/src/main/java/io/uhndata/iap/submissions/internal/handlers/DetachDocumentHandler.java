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

import java.util.Objects;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.submissions.internal.ParseStatus;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.DocumentVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.InvalidStateException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The service task that removes what was uploaded for a document requirement: every version of its document, and the
 * title the last upload gave it. The document stays, empty, as the requirement's part.
 *
 * <p>The rule is the one attaching follows: only the person who raised the request, and only while it is open
 * to changes.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class DetachDocumentHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "detachDocument";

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

        final String named = Payloads.requireText(context.getEvent(), AttachDocumentHandler.REQUIREMENT_PARAMETER,
            "The request does not say which document to remove");
        // Not filtered by its condition, so a document left from a requirement that stopped applying can still go
        final DocumentRequirement requirement = AttachDocumentHandler.findRequirement(submission, named)
            .orElseThrow(() -> new InvalidPayloadException(
                "There is no document requirement " + named + " in this request"));
        final Document attached = submission.getDocuments().stream()
            // An empty document holds nothing to remove
            .filter(Document::isAttached)
            .filter(document -> document.isFulfilling(requirement))
            .findFirst()
            .orElseThrow(() -> new InvalidPayloadException(
                "Nothing is attached for " + requirement.getLabel() + ", so there is nothing to remove"));
        // Removed mid-parse, the parse lands on nothing and the reading it was for never ends
        if (ParseStatus.isParsing(attached) || ParseStatus.isReading(submission)) {
            throw new InvalidStateException("Wait until the document has been read, or stop the reading first");
        }

        final ResourceResolver resolver = context.getResourceResolver();
        final Resource document = Objects.requireNonNull(resolver.getResource(attached.getPath()),
            "A document the submission just listed can be read by the same resolver");
        VersioningUtils.checkOut(target);
        DocumentReadings.dropAll(resolver, submission, attached);
        for (final DocumentVersion version : attached.getVersions()) {
            resolver.delete(Objects.requireNonNull(resolver.getResource(version.getPath()),
                "A version the document just listed can be read by the same resolver"));
        }
        Objects.requireNonNull(document.adaptTo(ModifiableValueMap.class),
            "A document read through a writing resolver is always modifiable").remove("title");
        context.recordRole(document, "removed the document from " + requirement.getLabel());
    }
}
