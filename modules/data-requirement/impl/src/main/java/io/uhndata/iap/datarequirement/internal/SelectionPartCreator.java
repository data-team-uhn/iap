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

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.datarequirement.models.DataRequirement;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCreator;

/**
 * Gives an empty selection to each data requirement that applies and has none yet. The completeness check marks the
 * empty selection as missing, and a save records the chosen fields into it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = PartCreator.class)
public class SelectionPartCreator implements PartCreator
{
    private final SelectionWriter writer;

    /**
     * Builds the creator.
     *
     * @param writer creates the selections
     */
    @Activate
    public SelectionPartCreator(@Reference final SelectionWriter writer)
    {
        this.writer = writer;
    }

    @Override
    public void createMissing(final Resource submission) throws PersistenceException
    {
        final Submission model = Objects.requireNonNull(submission.adaptTo(Submission.class),
            "Only a submission has parts");
        final List<DataRequirement> unanswered = model.getSchemaVersion()
            .getChildren(DataRequirement.RESOURCE_TYPE, DataRequirement.class).stream()
            .filter(model::isApplicable)
            .filter(requirement -> requirement.findSelectionIn(model) == null)
            .toList();
        for (final DataRequirement requirement : unanswered) {
            this.writer.createEmpty(submission, requirement);
        }
    }
}
