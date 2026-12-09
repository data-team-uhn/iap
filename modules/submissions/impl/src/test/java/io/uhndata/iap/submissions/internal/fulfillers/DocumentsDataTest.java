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

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.internal.CompletenessFixture;
import io.uhndata.iap.submissions.models.Submission;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.DETAILS;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.DOCTORS_NOTE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.document;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.submission;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link DocumentsData}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DocumentsDataTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final DocumentsData documents = new DocumentsData();

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, Set.of());
    }

    @Test
    void readsDocumentRequirementsUnderTheDocumentsVariable()
    {
        assertEquals("documents", this.documents.getVariable());
        assertTrue(this.documents.handles(this.requirement(DOCTORS_NOTE)));
        assertFalse(this.documents.handles(this.requirement(DETAILS)));
        assertEquals(List.of("title", "version"), this.documents.getNames(this.requirement(DOCTORS_NOTE)));
    }

    @Test
    void readsEachDocumentFulfillingTheRequirement() throws Exception
    {
        final Resource attached = document(this.context, DOCTORS_NOTE, true);
        Objects.requireNonNull(attached.adaptTo(ModifiableValueMap.class)).put("title", "Doctor's note");
        // Nothing uploaded yet, and untitled
        document(this.context, DOCTORS_NOTE, false);
        // Fulfilling another requirement
        document(this.context, DETAILS, true);

        assertEquals(List.of(Map.of("title", "Doctor's note", "version", 1), Map.of()),
            this.documents.getData(this.requirement(DOCTORS_NOTE), this.readSubmission()));
    }

    private Requirement requirement(final String name)
    {
        return Objects.requireNonNull(
            this.context.resourceResolver().getResource(VERSION_PATH + "/" + name).adaptTo(Requirement.class));
    }

    private Submission readSubmission() throws Exception
    {
        return Objects.requireNonNull(submission(this.context).adaptTo(Submission.class));
    }
}
