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
package io.uhndata.iap.submissions.models;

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
import io.uhndata.iap.schemas.models.Validation;
import io.uhndata.iap.submissions.models.ValidationResult.Outcome;
import io.uhndata.iap.submissions.testing.TestUploads;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link ValidationResult}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class ValidationResultTest
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private static final String RESULT_PATH = "/Submissions/submission/is_proposal";

    private static final String PROPOSAL = "/Submissions/submission/proposal";

    private static final String VALIDATION_PATH = "/Schemas/schema/1.0/proposal/is_proposal";

    private static final String VALIDATION_ID = "is-proposal-uuid";

    private static final String OTHER_PATH = "/Schemas/schema/1.0/consent/is_consent";

    private final SlingContext context = new SlingContext();

    private TestUploads uploads;

    private String upload;

    private int runs;

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, ValidationResult.class, Extraction.class,
            Validation.class, Document.class, DocumentVersion.class);
        this.context.create().resource(VALIDATION_PATH, Map.of(SLING_RESOURCE_TYPE, Validation.RESOURCE_TYPE,
            "confidenceThreshold", 0.8));
        this.context.create().resource(OTHER_PATH, SLING_RESOURCE_TYPE, Validation.RESOURCE_TYPE);
        this.uploads = new TestUploads(this.context);
        this.uploads.name(VALIDATION_ID, VALIDATION_PATH);
        this.upload = this.uploads.upload(PROPOSAL);
    }

    @Test
    void namesTheValidationItRecords()
    {
        assertEquals(VALIDATION_PATH, createResult(VALIDATION_ID).getValidation().getPath());
    }

    @Test
    void refusesToNameAValidationTheSessionCannotRead()
    {
        final ValidationResult result = createResult("unreadable-uuid");

        assertNull(result.findValidation());
        assertThrows(NullPointerException.class, result::getValidation);
    }

    @Test
    void isAboutItsOwnValidationOnly()
    {
        final ValidationResult result = createResult(VALIDATION_ID);

        assertTrue(result.isAbout(readValidation(VALIDATION_PATH)));
        assertFalse(result.isAbout(readValidation(OTHER_PATH)));
    }

    @Test
    void isAboutNothingWhenTheSessionCannotReadItsValidation()
    {
        assertFalse(createResult("unreadable-uuid").isAbout(readValidation(VALIDATION_PATH)));
    }

    @Test
    void isUndecidedBeforeTheModelIsAsked()
    {
        assertEquals(Outcome.UNDECIDED, createResult(VALIDATION_ID).getOutcome());
    }

    @Test
    void isUndecidedOnceTheUploadItReadIsReplaced()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes"), 0.9, null);
        this.uploads.upload(PROPOSAL);

        assertEquals(Outcome.UNDECIDED, readResult().getOutcome());
    }

    @Test
    void readsASureYes()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes"), 0.9, null);

        assertEquals(Outcome.YES, readResult().getOutcome());
    }

    @Test
    void readsASureNo()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("no"), 0.9, null);

        assertEquals(Outcome.NO, readResult().getOutcome());
    }

    @Test
    void readsTheCurrentRun()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes"), 0.95, null);
        addRun(List.of("no"), 0.85, null);

        assertEquals(Outcome.NO, readResult().getOutcome());
    }

    @Test
    void isUnsureBelowTheValidationsThreshold()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes"), 0.75, null);

        assertEquals(Outcome.UNSURE, readResult().getOutcome());
    }

    @Test
    void judgesARunByTheThresholdItRecorded()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes"), 0.75, 0.7);

        assertEquals(Outcome.YES, readResult().getOutcome());
    }

    @Test
    void usesTheDefaultThresholdWhenTheSessionCannotReadTheValidation()
    {
        createResult("unreadable-uuid");
        addRun(List.of("yes"), 0.75, null);

        assertEquals(Outcome.YES, readResult().getOutcome());
    }

    @Test
    void isUnsureWhenTheModelGaveNoConfidence()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes"), null, null);

        assertEquals(Outcome.UNSURE, readResult().getOutcome());
    }

    @Test
    void isUnsureWhenTheModelAnsweredBothWays()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("yes", "no"), 0.9, null);

        assertEquals(Outcome.UNSURE, readResult().getOutcome());
    }

    @Test
    void isUnsureWhenTheReplyIsNeitherYesNorNo()
    {
        createResult(VALIDATION_ID);
        addRun(List.of("probably"), 0.9, null);

        assertEquals(Outcome.UNSURE, readResult().getOutcome());
    }

    @Test
    void namesEachOutcomeByTheWordARunStores()
    {
        assertEquals(List.of("yes", "no", "unsure", "undecided"),
            List.of(Outcome.values()).stream().map(Outcome::getValue).toList());
    }

    private ValidationResult createResult(final String validation)
    {
        return this.context.create().resource(RESULT_PATH, Map.of(SLING_RESOURCE_TYPE,
            ValidationResult.RESOURCE_TYPE, "validation", validation)).adaptTo(ValidationResult.class);
    }

    private void addRun(final List<String> values, final Double confidence, final Double threshold)
    {
        final Map<String, Object> run = new HashMap<>(Map.of(SLING_RESOURCE_TYPE, Extraction.RESOURCE_TYPE,
            Extraction.EXTRACTED_VALUES_PROPERTY, values.toArray(String[]::new),
            Extraction.SOURCES_PROPERTY, new String[] { this.upload }));
        if (confidence != null) {
            run.put(Extraction.CONFIDENCE_PROPERTY, confidence);
        }
        if (threshold != null) {
            run.put(Extraction.CONFIDENCE_THRESHOLD_PROPERTY, threshold);
        }
        this.context.create().resource(RESULT_PATH + "/run" + this.runs++, run);
    }

    private ValidationResult readResult()
    {
        return this.context.resourceResolver().getResource(RESULT_PATH).adaptTo(ValidationResult.class);
    }

    private Validation readValidation(final String path)
    {
        return this.context.resourceResolver().getResource(path).adaptTo(Validation.class);
    }
}
