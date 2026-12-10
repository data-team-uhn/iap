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
import java.util.Map;

import javax.jcr.ItemNotFoundException;
import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.schemas.models.Validation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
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
    private static final String RESOURCE_TYPE = "sling:resourceType";

    private static final String RESULT_PATH = "/Submissions/submission/is_proposal";

    private static final String VALIDATION_PATH = "/Schemas/schema/1.0/is_proposal";

    private static final String VALIDATION_ID = "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345";

    private static final String OTHER_PATH = "/Schemas/schema/1.0/is_consent";

    private static final String GONE_ID = "6f1c1e6a-9d2b-4a7e-8c3f-0000000000ff";

    private static final double VALIDATION_THRESHOLD = 0.8;

    private static final double DEFAULT_THRESHOLD = 0.7;

    private final SlingContext context = new SlingContext();

    private int runCount;

    @BeforeEach
    void setUp()
        throws RepositoryException
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, ValidationResult.class, Extraction.class,
            Validation.class);
        this.context.create().resource(VALIDATION_PATH, Map.of(RESOURCE_TYPE, Validation.RESOURCE_TYPE,
            "confidenceThreshold", VALIDATION_THRESHOLD));
        this.context.create().resource(OTHER_PATH, RESOURCE_TYPE, Validation.RESOURCE_TYPE);
        final Node node = Mockito.mock(Node.class);
        Mockito.when(node.getPath()).thenReturn(VALIDATION_PATH);
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(VALIDATION_ID)).thenReturn(node);
        Mockito.when(session.getNodeByIdentifier(GONE_ID)).thenThrow(new ItemNotFoundException());
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
    }

    private ValidationResult createResult(final String validation)
    {
        final Map<String, Object> properties = new HashMap<>(Map.of(RESOURCE_TYPE, ValidationResult.RESOURCE_TYPE));
        if (validation != null) {
            properties.put("validation", validation);
        }
        return this.context.create().resource(RESULT_PATH, properties).adaptTo(ValidationResult.class);
    }

    private void addRun(final Map<String, Object> properties)
    {
        final Map<String, Object> run = new HashMap<>(properties);
        run.put(RESOURCE_TYPE, Extraction.RESOURCE_TYPE);
        this.context.create().resource(RESULT_PATH + "/run" + this.runCount++, run);
    }

    private Validation getValidation(final String path)
    {
        return this.context.resourceResolver().getResource(path).adaptTo(Validation.class);
    }

    @Test
    void namesTheValidationItRecords()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);

        assertEquals(VALIDATION_PATH, result.getValidation().getPath());
        assertTrue(result.isAbout(this.getValidation(VALIDATION_PATH)));
        assertFalse(result.isAbout(this.getValidation(OTHER_PATH)));
    }

    // A schema edit can remove the validation a result still names
    @Test
    void isAboutNothingWhenItsValidationIsGone()
    {
        final ValidationResult result = this.createResult(GONE_ID);

        assertNull(result.getValidation());
        assertFalse(result.isAbout(this.getValidation(VALIDATION_PATH)));
    }

    @Test
    void isAboutNothingWithoutAValidation()
    {
        final ValidationResult result = this.createResult(null);

        assertNull(result.getValidation());
        assertFalse(result.isAbout(this.getValidation(VALIDATION_PATH)));
    }

    @Test
    void hasNoOutcomeBeforeTheModelIsAsked()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);

        assertTrue(result.getExtractions().isEmpty());
        assertNull(result.getLatestExtraction());
        assertNull(result.getOutcome());
    }

    @Test
    void readsASureYesOrNo()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("extractedValues", new String[] { "yes" }, "confidence", 0.9));
        assertEquals(ValidationResult.OUTCOME_YES, result.getOutcome());

        this.addRun(Map.of("extractedValues", new String[] { "no" }, "confidence", VALIDATION_THRESHOLD));
        assertEquals(ValidationResult.OUTCOME_NO, result.getOutcome(), "a run at the threshold is sure");
    }

    // Only the newest run counts, even when an older one was surer
    @Test
    void readsTheNewestRun()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("extractedValues", new String[] { "yes" }, "confidence", 0.99));
        this.addRun(Map.of("extractedValues", new String[] { "no" }, "confidence", 0.85));

        assertNotNull(result.getLatestExtraction());
        assertEquals(2, result.getExtractions().size());
        assertEquals(ValidationResult.OUTCOME_NO, result.getOutcome());
    }

    @Test
    void isUnsureBelowTheValidationsThreshold()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("extractedValues", new String[] { "yes" }, "confidence", VALIDATION_THRESHOLD - 0.05));

        assertEquals(ValidationResult.OUTCOME_UNSURE, result.getOutcome());
    }

    @Test
    void usesTheDefaultThresholdWhenTheValidationIsGone()
    {
        final ValidationResult result = this.createResult(GONE_ID);
        this.addRun(Map.of("extractedValues", new String[] { "yes" }, "confidence", DEFAULT_THRESHOLD - 0.05));
        assertEquals(ValidationResult.OUTCOME_UNSURE, result.getOutcome());

        this.addRun(Map.of("extractedValues", new String[] { "yes" }, "confidence", DEFAULT_THRESHOLD + 0.05));
        assertEquals(ValidationResult.OUTCOME_YES, result.getOutcome());
    }

    @Test
    void isUnsureWhenTheRunFoundNothing()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("confidence", 0.9));

        assertEquals(ValidationResult.OUTCOME_UNSURE, result.getOutcome());
    }

    @Test
    void isUnsureWhenTheModelGaveNoConfidence()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("extractedValues", new String[] { "yes" }));

        assertEquals(ValidationResult.OUTCOME_UNSURE, result.getOutcome());
    }

    @Test
    void isUnsureWhenTheModelAnsweredBothWays()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("extractedValues", new String[] { "yes", "no" }, "confidence", 0.9));

        assertEquals(ValidationResult.OUTCOME_UNSURE, result.getOutcome());
    }

    // Not every provider keeps the reply to the options, and a reply off the list is still a guess
    @Test
    void isUnsureWhenTheReplyIsNeitherYesNorNo()
    {
        final ValidationResult result = this.createResult(VALIDATION_ID);
        this.addRun(Map.of("extractedValues", new String[] { "probably" }, "confidence", 0.9));

        assertEquals(ValidationResult.OUTCOME_UNSURE, result.getOutcome());
    }
}
