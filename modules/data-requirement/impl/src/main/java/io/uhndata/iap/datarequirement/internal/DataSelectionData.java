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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.datarequirement.models.CatalogueVersion;
import io.uhndata.iap.datarequirement.models.DataRequirement;
import io.uhndata.iap.datarequirement.models.Selection;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;

/**
 * The data chosen for a data requirement: the {@code fields} chosen, by their {@code database/collection/field} keys,
 * and the {@code catalogueVersion} the requirement offers them from, as its version reads, such as {@code 2026-08}.
 * Before anything is chosen there are no fields. A requirement whose reference leads to no catalogue version gives
 * none.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = FulfillerData.class)
public class DataSelectionData implements FulfillerData
{
    /** The variable the chosen data goes under. */
    static final String SELECTION_VARIABLE = "dataSelection";

    private static final String FIELDS_NAME = "fields";

    private static final String VERSION_NAME = "catalogueVersion";

    @Override
    public String getVariable()
    {
        return SELECTION_VARIABLE;
    }

    @Override
    public boolean handles(final Requirement requirement)
    {
        return requirement instanceof DataRequirement;
    }

    @Override
    public List<String> getNames(final Requirement requirement)
    {
        return List.of(FIELDS_NAME, VERSION_NAME);
    }

    @Override
    public Map<String, Object> getData(final Requirement generic, final Submission submission)
    {
        final DataRequirement requirement = (DataRequirement) generic;
        final Selection selection = requirement.findSelectionIn(submission);
        final Map<String, Object> read = new LinkedHashMap<>();
        read.put(FIELDS_NAME, selection == null ? List.of() : selection.getFieldKeys());
        final CatalogueVersion version = requirement.findCatalogueVersion();
        if (version != null) {
            read.put(VERSION_NAME, version.getVersion());
        }
        return read;
    }
}
