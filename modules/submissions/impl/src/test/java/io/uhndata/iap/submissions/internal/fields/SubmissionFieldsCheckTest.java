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
package io.uhndata.iap.submissions.internal.fields;

import java.util.HashMap;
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

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.internal.CompletenessFixture;
import io.uhndata.iap.templates.testing.TestTextTemplates;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.FORM_ITEM;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUBMISSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUPER_TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link SubmissionFieldsCheck}: what keeps a schema version's submission fields from being published.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SubmissionFieldsCheckTest
{
    private static final String TITLE = "title";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final SubmissionFieldsCheck check = new SubmissionFieldsCheck(new TestTextTemplates());

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, Set.of());
    }

    @Test
    void appliesToSchemaVersionsAlone()
    {
        assertTrue(this.check.appliesTo(version()));
        assertFalse(this.check.appliesTo(this.context.resourceResolver().getResource(SUBMISSION_PATH)));
    }

    @Test
    void passesAVersionThatDeclaresNoField()
    {
        assertEquals(List.of(), this.check.check(version()));
    }

    @Test
    void passesTemplatesReadingWhatASubmissionOffers()
    {
        declare(Map.of(TITLE, "#foreach($word in [$!answers.note])$word#end $answers.reason "
            + "$date.format($answers.startDate, 'd MMMM') $submission.serialNumber"));

        assertEquals(List.of(), this.check.check(version()));
    }

    @Test
    void refusesAFieldASubmissionMayNotDerive()
    {
        declare(Map.of("createdBy", "$submission.serialNumber"));

        assertEquals(List.of("A submission cannot derive its createdBy; it can derive title"),
            this.check.check(version()));
    }

    @Test
    void refusesATemplateThatDoesNotParse()
    {
        declare(Map.of(TITLE, "#if($answers.note"));

        final List<String> problems = this.check.check(version());

        assertEquals(1, problems.size());
        assertTrue(problems.get(0).startsWith("The template of the submission's title does not parse"),
            problems.get(0));
    }

    @Test
    void refusesAnAnswerToAQuestionTheVersionLacks()
    {
        declare(Map.of(TITLE, "$answers.mood"));

        assertEquals(List.of("The template of the submission's title reads the answer to mood, which is not a question "
            + "of this version"), this.check.check(version()));
    }

    @Test
    void refusesAnAnswerNamedByTwoQuestions()
    {
        this.context.create().resource(VERSION_PATH + "/details/why/note", Map.of(
            TYPE, Question.RESOURCE_TYPE, SUPER_TYPE, FORM_ITEM, "text", "A note on why?"));
        declare(Map.of(TITLE, "$answers.note"));

        assertEquals(List.of("The template of the submission's title reads the answer to note, which names 2 questions "
            + "of this version"), this.check.check(version()));
    }

    @Test
    void refusesASubmissionValueItDoesNotOffer()
    {
        declare(Map.of(TITLE, "$submission.createdBy"));

        assertEquals(List.of("The template of the submission's title reads the submission's createdBy, which it does "
            + "not offer"), this.check.check(version()));
    }

    private void declare(final Map<String, Object> templates)
    {
        final Map<String, Object> properties = new HashMap<>(templates);
        properties.put("jcr:primaryType", "sch:SubmissionFields");
        this.context.create().resource(VERSION_PATH + "/submissionFields", properties);
    }

    private Resource version()
    {
        return this.context.resourceResolver().getResource(VERSION_PATH);
    }
}
