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

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link Validation}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class ValidationTest
{
    private static final String DOCUMENT_PATH = "/Schemas/schema/1.0/proposal";

    private static final String VALIDATION_PATH = DOCUMENT_PATH + "/is_proposal";

    private static final String TYPE = "sling:resourceType";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, DocumentRequirement.class,
            Validation.class);
        this.context.create().resource(DOCUMENT_PATH, Map.of(TYPE, DocumentRequirement.RESOURCE_TYPE,
            "sling:resourceSuperType", Requirement.RESOURCE_TYPE, "label", "Proposal"));
    }

    @Test
    void exposesItsLabelAndPrompt()
    {
        final Validation validation = createValidation(Map.of("label", "Is this a research proposal?",
            "prompt", "Decide whether this document is a research proposal."));

        assertEquals("Is this a research proposal?", validation.getLabel());
        assertEquals("Decide whether this document is a research proposal.", validation.getPrompt());
    }

    @Test
    void exposesItsIdentifier()
    {
        final Validation validation = createValidation(Map.of("jcr:uuid", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));

        assertEquals("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345", validation.getIdentifier());
    }

    @Test
    void usesTheDefaultThresholdWhenNoneIsGiven()
    {
        assertEquals(0.7, createValidation(Map.of()).getConfidenceThreshold());
    }

    @Test
    void usesTheThresholdItIsGiven()
    {
        assertEquals(0.9, createValidation(Map.of("confidenceThreshold", 0.9d)).getConfidenceThreshold());
    }

    @Test
    void readsItsReferenceFile()
    {
        createValidation(Map.of());
        this.context.create().resource(VALIDATION_PATH + "/reference", PRIMARY_TYPE, "nt:file");
        this.context.create().resource(VALIDATION_PATH + "/reference.md", PRIMARY_TYPE, "nt:file");

        assertEquals("reference", getValidation().getReference().getName());
    }

    @Test
    void readsAMarkdownReferenceFile()
    {
        createValidation(Map.of());
        this.context.create().resource(VALIDATION_PATH + "/reference.md", PRIMARY_TYPE, "nt:file");

        assertEquals("reference.md", getValidation().getReference().getName());
    }

    @Test
    void ignoresAReferenceThatIsNotAFile()
    {
        createValidation(Map.of());
        this.context.create().resource(VALIDATION_PATH + "/reference", PRIMARY_TYPE, "nt:unstructured");

        assertNull(getValidation().getReference());
    }

    @Test
    void hasNoReferenceUnlessGivenOne()
    {
        assertNull(createValidation(Map.of()).getReference());
    }

    @Test
    void knowsTheRequirementItChecks()
    {
        assertEquals(DOCUMENT_PATH, createValidation(Map.of()).getRequirement().getPath());
    }

    @Test
    void refusesToStandOutsideARequirement()
    {
        final Validation stray = this.context.create().resource("/Schemas/schema/1.0/stray", TYPE,
            Validation.RESOURCE_TYPE).adaptTo(Validation.class);

        assertThrows(NullPointerException.class, stray::getRequirement);
    }

    @Test
    void isListedByItsRequirement()
    {
        createValidation(Map.of());
        this.context.create().resource(DOCUMENT_PATH + "/section", TYPE, "sch/SectionRequirement");

        final List<Validation> validations = this.context.resourceResolver().getResource(DOCUMENT_PATH)
            .adaptTo(DocumentRequirement.class).getValidations();

        assertEquals(List.of(VALIDATION_PATH), validations.stream().map(Validation::getPath).toList());
    }

    private Validation createValidation(final Map<String, Object> properties)
    {
        final Map<String, Object> all = new HashMap<>(properties);
        all.put(TYPE, Validation.RESOURCE_TYPE);
        this.context.create().resource(VALIDATION_PATH, all);
        return getValidation();
    }

    private Validation getValidation()
    {
        return this.context.resourceResolver().getResource(VALIDATION_PATH).adaptTo(Validation.class);
    }
}
