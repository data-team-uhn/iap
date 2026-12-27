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
package io.uhndata.iap.datarequirement.internal;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.datarequirement.models.CatalogueVersion;
import io.uhndata.iap.datarequirement.models.DataRequirement;
import io.uhndata.iap.datarequirement.models.Selection;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.submissions.spi.PartLink;

/**
 * Carries data selections over to a follow-up. Each of its data requirements linked to one of the original's version
 * starts with the fields chosen there. Both must offer the same catalogue, though not the same version of it. A link
 * to any other part is a mistake in the schema, and is recorded rather than followed.
 *
 * <p>Every field is carried, including one the follow-up's version of the catalogue no longer offers, so that the
 * submitter sees what was dropped.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = PartCarrier.class)
public class SelectionCarrier implements PartCarrier
{
    private static final Logger LOGGER = LoggerFactory.getLogger(SelectionCarrier.class);

    private final SelectionWriter writer;

    /**
     * Builds the carrier.
     *
     * @param writer writes the follow-up's selections
     */
    @Activate
    public SelectionCarrier(@Reference final SelectionWriter writer)
    {
        this.writer = writer;
    }

    @Override
    public void carryOver(final Resource followUp, final Submission original, final List<PartLink> links)
        throws PersistenceException
    {
        final Submission model =
            Objects.requireNonNull(followUp.adaptTo(Submission.class), "Only a submission has selections");
        for (final PartLink link : links) {
            if (!link.part().isOfType(DataRequirement.RESOURCE_TYPE)) {
                continue;
            }
            final DataRequirement requirement = asRequirement(link.part());
            if (!offersTheSameCatalogue(requirement, link.source())) {
                reportMismatch(link);
                continue;
            }
            final DataRequirement source = asRequirement(link.source());
            final List<String> chosen = original.isApplicable(source) ? fieldsChosenIn(original, source) : List.of();
            if (!chosen.isEmpty() && fieldsChosenIn(model, requirement).isEmpty()) {
                this.writer.store(followUp, requirement, chosen);
            }
        }
    }

    private static List<String> fieldsChosenIn(final Submission submission, final DataRequirement requirement)
    {
        final Selection selection = requirement.findSelectionIn(submission);
        return selection == null ? List.of() : selection.getFieldKeys();
    }

    /**
     * Whether a part asks for fields a requirement can start from: it is a data requirement on the same catalogue.
     *
     * @param requirement the follow-up's requirement
     * @param source the part its link points at
     * @return {@code true} when both name a version of one catalogue
     */
    private static boolean offersTheSameCatalogue(final DataRequirement requirement, final Content source)
    {
        final Optional<String> catalogue = catalogueOf(requirement);
        return source.isOfType(DataRequirement.RESOURCE_TYPE) && catalogue.isPresent()
            && catalogue.equals(catalogueOf(asRequirement(source)));
    }

    private static Optional<String> catalogueOf(final DataRequirement requirement)
    {
        return Optional.ofNullable(requirement.findCatalogueVersion())
            .map(CatalogueVersion::getCatalogue)
            .map(Content::getPath);
    }

    private static DataRequirement asRequirement(final Content part)
    {
        return Objects.requireNonNull(part.as(DataRequirement.class), "A data requirement adapts to its model");
    }

    private static void reportMismatch(final PartLink link)
    {
        LOGGER.warn("Data requirement {} carries over from {}, which does not choose from the same catalogue",
            link.part().getPath(), link.source().getPath());
        ErrorLogger.logProblem("A carriesOver link joins a data requirement to a part that does not choose from the "
            + "same catalogue", ErrorContext.of(SelectionCarrier.class, "carryOver").about(link.part().getPath())
                .with("source", link.source().getPath()));
    }
}
