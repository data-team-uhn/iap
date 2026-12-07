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
import io.uhndata.iap.submissions.internal.fulfillers.AnswersData;
import io.uhndata.iap.submissions.internal.fulfillers.DocumentsData;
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
 * Tests for {@link PropertyTemplatesCheck}: what keeps a schema version's property templates from being published.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class PropertyTemplatesCheckTest
{
    private static final String TITLE = "title";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final PropertyTemplatesCheck check =
        new PropertyTemplatesCheck(new TestTextTemplates(), List.of(new AnswersData(), new DocumentsData()));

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
    void passesAVersionThatDeclaresNoTemplate()
    {
        assertEquals(List.of(), this.check.check(version()));
    }

    @Test
    void passesTemplatesReadingWhatASubmissionOffers()
    {
        declare(Map.of(TITLE, "#foreach($word in [$!answers.details.note])$word#end $answers.details.reason "
            + "$date.format($answers.details.startDate, 'd MMMM') $submission.serialNumber $answers.details "
            + "#foreach($document in $documents.doctorsNote)$document.title#end"));

        assertEquals(List.of(), this.check.check(version()));
    }

    @Test
    void refusesAPropertyASubmissionMayNotDerive()
    {
        declare(Map.of("createdBy", "$submission.serialNumber"));

        assertEquals(List.of("A submission cannot derive its createdBy; it can derive title"),
            this.check.check(version()));
    }

    @Test
    void refusesATemplateThatDoesNotParse()
    {
        declare(Map.of(TITLE, "#if($answers.details.note"));

        final List<String> problems = this.check.check(version());

        assertEquals(1, problems.size());
        assertTrue(problems.get(0).startsWith("The template of the submission's title does not parse"),
            problems.get(0));
    }

    @Test
    void refusesANameTheRequirementDoesNotOffer()
    {
        declare(Map.of(TITLE, "$answers.details.mood"));

        assertEquals(List.of("The template of the submission's title reads answers.details.mood, which details does "
            + "not offer"), this.check.check(version()));
    }

    @Test
    void refusesARequirementTheVariableDoesNotRead()
    {
        declare(Map.of(TITLE, "$answers.doctorsNote.title"));

        assertEquals(List.of("The template of the submission's title reads answers.doctorsNote.title, but doctorsNote "
            + "is no requirement of this version read as answers"), this.check.check(version()));
    }

    @Test
    void refusesANameThatNamesTwoThings()
    {
        this.context.create().resource(VERSION_PATH + "/details/why/note", Map.of(
            TYPE, Question.RESOURCE_TYPE, SUPER_TYPE, FORM_ITEM, "text", "A note on why?"));
        declare(Map.of(TITLE, "$answers.details.note"));

        assertEquals(List.of("The template of the submission's title reads answers.details.note, which names 2 things "
            + "in details"), this.check.check(version()));
    }

    @Test
    void readsNothingOfARequirementNoFulfillerReads()
    {
        declare(Map.of(TITLE, "$!documents.doctorsNote"));

        // Without a fulfiller reading documents, the name is the template's own
        assertEquals(List.of(), new PropertyTemplatesCheck(new TestTextTemplates(), List.of(new AnswersData()))
            .check(version()));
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
        properties.put("jcr:primaryType", "sch:PropertyTemplates");
        this.context.create().resource(VERSION_PATH + "/propertyTemplates", properties);
    }

    private Resource version()
    {
        return this.context.resourceResolver().getResource(VERSION_PATH);
    }
}
