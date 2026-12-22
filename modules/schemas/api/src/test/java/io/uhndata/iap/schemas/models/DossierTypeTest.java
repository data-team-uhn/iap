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
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link DossierType}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DossierTypeTest
{
    private static final String TYPE = "sling:resourceType";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, DossierType.class);
    }

    @Test
    void saysWhatItIsCalledAndWhatItHolds()
    {
        final DossierType study = this.type("study", Map.of(TYPE, DossierType.RESOURCE_TYPE,
            "label", "Study", "description", "A protocol and its amendments", "creation", "always"));

        assertEquals("Study", study.getLabel());
        assertEquals("A protocol and its amendments", study.getDescription());
        assertEquals(DossierCreation.ALWAYS, study.getCreation());
    }

    @Test
    void createsADossierWhenNeededIfAsked()
    {
        assertEquals(DossierCreation.WHEN_NEEDED,
            this.type("pfq", Map.of(TYPE, DossierType.RESOURCE_TYPE, "creation", "whenNeeded")).getCreation());
    }

    @Test
    void createsADossierAlwaysWhenItsCreationIsUnsetOrUnknown()
    {
        final DossierType unset = this.type("unset", Map.of(TYPE, DossierType.RESOURCE_TYPE));
        final DossierType unknown = this.type("unknown", Map.of(TYPE, DossierType.RESOURCE_TYPE, "creation", "often"));

        assertEquals(DossierCreation.ALWAYS, unset.getCreation());
        assertEquals(DossierCreation.ALWAYS, unknown.getCreation());
        assertNull(unset.getDescription());
    }

    @Test
    void opensADossierWithTheSubmissionOnlyAlways()
    {
        assertTrue(DossierCreation.ALWAYS.opensWithTheSubmission());
        assertFalse(DossierCreation.WHEN_NEEDED.opensWithTheSubmission());
    }

    @Test
    void documentsItselfByItsLabelAndWhenItsDossierIsCreated()
    {
        final DossierType study = this.type("study", Map.of(TYPE, DossierType.RESOURCE_TYPE, "label", "Study"));
        final DossierType pfq = this.type("pfq", Map.of(TYPE, DossierType.RESOURCE_TYPE, "label", "PFQ",
            "creation", "whenNeeded"));

        assertEquals("Study", study.getDocumentationLabel());
        assertEquals(List.of("**Created**: with the first submission"), study.getDocumentationDetails());
        assertEquals(List.of("**Created**: when a follow-up is started"), pfq.getDocumentationDetails());
    }

    private DossierType type(final String name, final Map<String, Object> properties)
    {
        final Resource resource = this.context.create().resource("/DossierTypes/" + name, properties);
        return resource.adaptTo(DossierType.class);
    }
}
