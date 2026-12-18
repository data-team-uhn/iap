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
package io.uhndata.iap.schemas.models;

import java.util.List;
import java.util.stream.Collectors;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.autodoc.api.AutoDocumentable;
import io.uhndata.iap.autodoc.api.DocumentedItem;
import io.uhndata.iap.content.models.Content;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Unit tests for {@link DossierTypesHomepage}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DossierTypesHomepageTest
{
    private static final String TYPE = "sling:resourceType";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, DossierType.class, DossierTypesHomepage.class);
    }

    @Test
    void listsItsDossierTypesInStoredOrder()
    {
        final Resource homepage = this.context.create().resource("/DossierTypes", TYPE,
            DossierTypesHomepage.RESOURCE_TYPE);
        this.context.create().resource("/DossierTypes/study", TYPE, DossierType.RESOURCE_TYPE, "label", "Study");
        this.context.create().resource("/DossierTypes/notes", TYPE, "data/Content");
        this.context.create().resource("/DossierTypes/pfq", TYPE, DossierType.RESOURCE_TYPE, "label", "PFQ");

        final List<String> labels = homepage.adaptTo(DossierTypesHomepage.class).getDossierTypes().stream()
            .map(DossierType::getLabel)
            .collect(Collectors.toList());

        assertEquals(List.of("Study", "PFQ"), labels);
    }

    @Test
    void documentsItsTypesUnderItsOwnTitle()
    {
        final Resource homepage = this.context.create().resource("/DossierTypes", TYPE,
            DossierTypesHomepage.RESOURCE_TYPE, "title", "Dossier types", "description", "Every kind of dossier.");
        this.context.create().resource("/DossierTypes/study", TYPE, DossierType.RESOURCE_TYPE, "label", "Study");
        final AutoDocumentable catalogue = homepage.adaptTo(AutoDocumentable.class);

        assertEquals("Dossier types", catalogue.getDocumentationTitle());
        assertEquals("Every kind of dossier.", catalogue.getDocumentationIntro());
        assertEquals(List.of("Study"), catalogue.getDocumentedItems().stream()
            .map(DocumentedItem::getDocumentationLabel)
            .collect(Collectors.toList()));
    }
}
