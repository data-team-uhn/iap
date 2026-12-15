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

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.submissions.testing.TestUploads;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Unit tests for {@link ExtractablePart}, through an {@link Answer}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class ExtractablePartTest
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private static final String ANSWER_PATH = "/Submissions/submission/duration";

    private static final String PROPOSAL = "/Submissions/submission/proposal";

    private static final String CONSENT = "/Submissions/submission/consent";

    private final SlingContext context = new SlingContext();

    private TestUploads uploads;

    private int runs;

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, Answer.class, Extraction.class,
            Document.class, DocumentVersion.class);
        this.uploads = new TestUploads(this.context);
        this.context.create().resource(ANSWER_PATH, SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE);
    }

    @Test
    void hasNoCurrentRunWhenNeverRead()
    {
        assertNull(readAnswer().getCurrentExtraction());
    }

    @Test
    void takesTheNewestRunOnTheLatestUpload()
    {
        final String upload = this.uploads.upload(PROPOSAL);
        addRun(List.of("24 months"), upload);
        addRun(List.of("30 months"), upload);

        assertEquals(List.of("30 months"), readAnswer().getCurrentExtraction().getExtractedValues());
    }

    @Test
    void hasNoCurrentRunOnceTheUploadIsReplaced()
    {
        addRun(List.of("24 months"), this.uploads.upload(PROPOSAL));
        this.uploads.upload(PROPOSAL);

        assertNull(readAnswer().getCurrentExtraction());
    }

    @Test
    void keepsAnOlderRunOnTheLatestUploadOverANewerStaleOne()
    {
        final String old = this.uploads.upload(PROPOSAL);
        final String latest = this.uploads.upload(PROPOSAL);
        addRun(List.of("30 months"), latest);
        addRun(List.of("24 months"), old);

        assertEquals(List.of("30 months"), readAnswer().getCurrentExtraction().getExtractedValues());
    }

    @Test
    void hasNoCurrentRunWhenTheNewestFreshRunFoundNothing()
    {
        final String upload = this.uploads.upload(PROPOSAL);
        addRun(List.of("24 months"), upload);
        addRun(List.of(), upload);

        assertNull(readAnswer().getCurrentExtraction());
    }

    @Test
    void ignoresARunThatNamesNoUpload()
    {
        addRun(List.of("24 months"));

        assertNull(readAnswer().getCurrentExtraction());
    }

    @Test
    void ignoresARunWhoseUploadIsGone()
    {
        addRun(List.of("24 months"), "removed-upload");

        assertNull(readAnswer().getCurrentExtraction());
    }

    @Test
    void needsEveryDocumentARunReadToBeLatest()
    {
        addRun(List.of("yes"), this.uploads.upload(PROPOSAL), this.uploads.upload(CONSENT));
        assertEquals(List.of("yes"), readAnswer().getCurrentExtraction().getExtractedValues());

        this.uploads.upload(CONSENT);
        assertNull(readAnswer().getCurrentExtraction());
    }

    private void addRun(final List<String> values, final String... sources)
    {
        final Map<String, Object> run = new HashMap<>(Map.of(SLING_RESOURCE_TYPE, Extraction.RESOURCE_TYPE));
        if (!values.isEmpty()) {
            run.put(Extraction.EXTRACTED_VALUES_PROPERTY, values.toArray(String[]::new));
        }
        if (sources.length > 0) {
            run.put(Extraction.SOURCES_PROPERTY, sources);
        }
        this.context.create().resource(ANSWER_PATH + "/run" + this.runs++, run);
    }

    private Answer readAnswer()
    {
        final Resource answer = this.context.resourceResolver().getResource(ANSWER_PATH);
        return answer.adaptTo(Answer.class);
    }
}
