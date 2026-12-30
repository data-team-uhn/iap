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
package io.uhndata.iap.submissions.internal.properties;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.submissions.internal.CompletenessFixture;
import io.uhndata.iap.submissions.internal.fulfillers.AnswersData;
import io.uhndata.iap.submissions.internal.fulfillers.DocumentsData;
import io.uhndata.iap.submissions.models.Submission;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.START_DATE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Tests for {@link SubmissionVariables}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SubmissionVariablesTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final SubmissionVariables variables =
        new SubmissionVariables(List.of(new AnswersData(), new DocumentsData()));

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, Set.of());
    }

    @Test
    void offersWhatTheSubmissionHoldsByFulfillerAndRequirement() throws Exception
    {
        CompletenessFixture.answer(this.context, START_DATE, "2026-03-03");

        final Map<String, Object> read = this.variables.getVariables(CompletenessFixture.submission(this.context));

        assertEquals(Map.of("details", Map.of("startDate", "2026-03-03")), read.get("answers"));
    }

    @Test
    void offersEveryVariableEmptyWhereTheSchemaVersionCannotBeRead()
    {
        final Resource orphan = this.context.create().resource("/Submissions/orphan",
            Map.of(TYPE, Submission.RESOURCE_TYPE, "serialNumber", "TO-00042"));

        assertEquals(
            Map.of("answers", Map.of(), "documents", Map.of(), "submission", Map.of("serialNumber", "TO-00042")),
            this.variables.getVariables(orphan));
    }

    @Test
    void offersNothingAboutAnythingButASubmission()
    {
        assertEquals(Map.of(), this.variables.getVariables(this.context.resourceResolver().getResource(VERSION_PATH)));
    }
}
