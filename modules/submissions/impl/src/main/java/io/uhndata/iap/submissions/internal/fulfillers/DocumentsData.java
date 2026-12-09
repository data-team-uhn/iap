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
package io.uhndata.iap.submissions.internal.fulfillers;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Document;
import io.uhndata.iap.submissions.models.DocumentVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;

/**
 * The documents uploaded for a document requirement, one entry each, since several documents can fulfill it: its
 * {@code title}, and the number of its current {@code version}. A document nothing was uploaded into yet has no
 * version.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = FulfillerData.class)
public class DocumentsData implements FulfillerData
{
    /** The variable the documents go under. */
    static final String DOCUMENTS_VARIABLE = "documents";

    private static final String TITLE_NAME = "title";

    private static final String VERSION_NAME = "version";

    @Override
    public String getVariable()
    {
        return DOCUMENTS_VARIABLE;
    }

    @Override
    public boolean handles(final Requirement requirement)
    {
        return requirement instanceof DocumentRequirement;
    }

    @Override
    public List<String> getNames(final Requirement requirement)
    {
        return List.of(TITLE_NAME, VERSION_NAME);
    }

    @Override
    public List<Map<String, Object>> getData(final Requirement requirement, final Submission submission)
    {
        return submission.getDocuments().stream()
            .filter(document -> document.isFulfilling(requirement))
            .map(DocumentsData::read)
            .collect(Collectors.toList());
    }

    private static Map<String, Object> read(final Document document)
    {
        final Map<String, Object> read = new LinkedHashMap<>();
        if (document.getTitle() != null) {
            read.put(TITLE_NAME, document.getTitle());
        }
        final DocumentVersion current = document.getCurrentVersion();
        if (current != null) {
            read.put(VERSION_NAME, current.getNumber());
        }
        return read;
    }
}
