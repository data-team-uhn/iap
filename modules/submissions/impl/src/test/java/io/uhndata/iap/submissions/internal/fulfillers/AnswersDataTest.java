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

import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.internal.CompletenessFixture;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.testing.Referenceables;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.DETAILS;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.DOCTORS_NOTE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.FORM_ITEM;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.NOTE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.REASON;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.REQUIREMENT;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.START_DATE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUBMISSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUPER_TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.answer;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.submission;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link AnswersData}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AnswersDataTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final AnswersData answers = new AnswersData();

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, Set.of());
    }

    @Test
    void readsFormsUnderTheNameAnswers()
    {
        assertEquals("answers", this.answers.getName());
        assertTrue(this.answers.handles(this.requirement(DETAILS)));
        assertFalse(this.answers.handles(this.requirement(DOCTORS_NOTE)));
    }

    @Test
    void readsTheAnswersToTheFormByQuestionNameAndPath() throws Exception
    {
        answer(this.context, START_DATE, "2026-12-24");
        answer(this.context, REASON, "Family", "Travel");
        // Holding no value, so nothing to read
        answer(this.context, NOTE);

        // A question at the top of the form has its name for its path
        assertEquals(Map.of("startDate", "2026-12-24", "reason", "Family, Travel", "why/reason", "Family, Travel"),
            this.answers.getData(this.requirement(DETAILS), this.readSubmission()));
    }

    @Test
    void readsAQuestionSharingAnotherOnesNameByItsPath() throws Exception
    {
        this.question(DETAILS + "/later/startDate");
        answer(this.context, DETAILS + "/later/startDate", "2027-01-04");
        answer(this.context, START_DATE, "2026-12-24");

        final Map<String, String> read = this.answers.getData(this.requirement(DETAILS), this.readSubmission());

        assertEquals("2027-01-04", read.get("later/startDate"));
        // The top-level question's path, which a name never displaces
        assertEquals("2026-12-24", read.get("startDate"));
    }

    @Test
    void leavesOutTheAnswersToAnotherFormAndToNoQuestion() throws Exception
    {
        this.context.create().resource(VERSION_PATH + "/other", Map.of(
            TYPE, FormRequirement.RESOURCE_TYPE, SUPER_TYPE, REQUIREMENT, "label", "Other"));
        this.context.create().resource(VERSION_PATH + "/other/elsewhere", Map.of(
            TYPE, Question.RESOURCE_TYPE, SUPER_TYPE, FORM_ITEM, "text", "Elsewhere?"));
        new Referenceables(this.context.resourceResolver())
            .identify(VERSION_PATH + "/other/elsewhere");
        answer(this.context, "other/elsewhere", "yes");
        this.context.create().resource(SUBMISSION_PATH + "/stray", Map.of(
            TYPE, Answer.RESOURCE_TYPE, "value", new String[] { "lost" }));

        assertEquals(Map.of(), this.answers.getData(this.requirement(DETAILS), this.readSubmission()));
        assertEquals(Map.of("elsewhere", "yes"),
            this.answers.getData(this.requirement("other"), this.readSubmission()));
    }

    private void question(final String path)
    {
        final String section = path.substring(0, path.lastIndexOf('/'));
        this.context.create().resource(VERSION_PATH + "/" + section, Map.of(
            TYPE, Section.RESOURCE_TYPE, SUPER_TYPE, FORM_ITEM, "title", "Later"));
        this.context.create().resource(VERSION_PATH + "/" + path, Map.of(
            TYPE, Question.RESOURCE_TYPE, SUPER_TYPE, FORM_ITEM, "text", "When, later?"));
        new Referenceables(this.context.resourceResolver()).identify(VERSION_PATH + "/" + path);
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
