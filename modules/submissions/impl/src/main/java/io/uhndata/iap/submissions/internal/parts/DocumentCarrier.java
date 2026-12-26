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

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.submissions.spi.PartLink;

/**
 * Carries documents over to a follow-up. Each of its document requirements linked to one of the original's version
 * starts with the file the original holds there: its newest version, as it was uploaded. The older versions stay
 * behind, and so does whatever parsing made of the file. A link to a part that takes no document is a mistake in the
 * schema, and is recorded rather than followed.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = PartCarrier.class)
public class DocumentCarrier implements PartCarrier
{
    private static final Logger LOGGER = LoggerFactory.getLogger(DocumentCarrier.class);

    private final DocumentWriter writer;

    /**
     * Builds the carrier.
     *
     * @param writer writes the follow-up's documents
     */
    @Activate
    public DocumentCarrier(@Reference final DocumentWriter writer)
    {
        this.writer = writer;
    }

    @Override
    public void carryOver(final Resource followUp, final Submission original, final List<PartLink> links)
        throws PersistenceException
    {
        final Submission model =
            Objects.requireNonNull(followUp.adaptTo(Submission.class), "Only a submission has documents");
        for (final PartLink link : links) {
            if (!link.part().isOfType(DocumentRequirement.RESOURCE_TYPE)) {
                continue;
            }
            if (!link.source().isOfType(DocumentRequirement.RESOURCE_TYPE)) {
                reportMismatch(link);
                continue;
            }
            final DocumentRequirement requirement = asRequirement(link.part());
            final Document given = findDocumentGiven(original, asRequirement(link.source()));
            if (given != null && !hasFile(model, requirement)) {
                this.writer.attach(followUp, requirement, asUpload(given));
            }
        }
    }

    /** The document a submission holds for a requirement it is asked; {@code null} if there is none with a file. */
    private static Document findDocumentGiven(final Submission submission, final DocumentRequirement requirement)
    {
        return Optional.of(submission)
            .filter(asked -> asked.isApplicable(requirement))
            .map(asked -> asked.findDocumentFor(requirement))
            .filter(document -> document.getCurrentFile() != null)
            .orElse(null);
    }

    private static boolean hasFile(final Submission submission, final DocumentRequirement requirement)
    {
        final Document document = submission.findDocumentFor(requirement);
        return document != null && document.isAttached();
    }

    private static Upload asUpload(final Document document) throws PersistenceException
    {
        final Resource file = Objects.requireNonNull(document.getCurrentFile(), "Only a document with a file is given");
        final Resource content = Objects.requireNonNull(file.getChild("jcr:content"), "A stored file has content");
        try {
            return new Upload(document.getTitle(), content.getValueMap().get("jcr:mimeType", String.class),
                Objects.requireNonNull(content.adaptTo(Node.class), "A stored file is backed by a JCR node")
                    .getProperty("jcr:data").getBinary());
        } catch (final RepositoryException e) {
            throw new PersistenceException("Could not read " + file.getPath() + " to carry it over", e);
        }
    }

    private static DocumentRequirement asRequirement(final Content part)
    {
        return Objects.requireNonNull(part.as(DocumentRequirement.class), "A document requirement adapts to its model");
    }

    private static void reportMismatch(final PartLink link)
    {
        LOGGER.warn("Document requirement {} carries over from {}, which takes no document", link.part().getPath(),
            link.source().getPath());
        ErrorLogger.logProblem("A carriesOver link joins a document requirement to a part that takes no document",
            ErrorContext.of(DocumentCarrier.class, "carryOver").about(link.part().getPath())
                .with("source", link.source().getPath()));
    }
}
