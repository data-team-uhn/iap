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

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.conditions.models.SingleCondition;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.tags.testing.PropertyTagging;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Question}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class QuestionTest
{
    private static final String RETIRED = "retired";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, Question.class, AnswerOption.class);
    }

    @Test
    void exposesItsIdentifier()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/identified", Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE,
            "jcr:uuid", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));

        assertEquals("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345", resource.adaptTo(Question.class).getIdentifier());
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/q",
            "sling:resourceType", Question.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(Question.class));
    }

    @Test
    void exposesQuestionProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/q", Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE,
            "text", "Does this study involve human subjects?",
            "description", "Select the option that best describes your study",
            "dataType", "boolean",
            "minAnswers", 1L,
            "maxAnswers", 1L));
        final Question question = resource.adaptTo(Question.class);

        assertEquals("Does this study involve human subjects?", question.getText());
        assertEquals("Select the option that best describes your study", question.getDescription());
        assertEquals("boolean", question.getDataType());
        assertEquals(1, question.getMinAnswers());
        assertEquals(1, question.getMaxAnswers());
        assertTrue(question.isRequired());
        assertFalse(question.isMultiple());
    }

    @Test
    void derivesRequiredAndMultipleFromTheCounts()
    {
        final Question range = this.question("keywords", Map.of("minAnswers", 2L, "maxAnswers", 4L));
        assertTrue(range.isRequired());
        assertTrue(range.isMultiple());

        final Question unbounded = this.question("notes", Map.of("minAnswers", 0L, "maxAnswers", -1L));
        assertFalse(unbounded.isRequired());
        assertTrue(unbounded.isMultiple());
    }

    @Test
    void exposesTheValueConstraints()
    {
        final Question question = this.question("participants", Map.of(
            "dataType", "long",
            "minValue", 1.0d,
            "maxValue", 500.0d,
            "pattern", "[0-9]+",
            "patternMessage", "Enter a whole number."));

        assertEquals(1.0d, question.getMinValue());
        assertEquals(500.0d, question.getMaxValue());
        assertEquals("[0-9]+", question.getPattern());
        assertEquals("Enter a whole number.", question.getPatternMessage());
    }

    @Test
    void offersItsOptionsInTheOrderTheyAreDeclared()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/duration",
            "sling:resourceType", Question.RESOURCE_TYPE);
        this.option(resource, "half", "half-day", "Half day");
        this.option(resource, "full", "full-day", "Full day");
        this.option(resource, "several", "multiple-days", "Several days");
        this.context.create().resource(resource.getPath() + "/cond:condition",
            "sling:resourceType", "cond/SingleCondition");

        final List<AnswerOption> options = resource.adaptTo(Question.class).getOptions();

        assertEquals(List.of("half-day", "full-day", "multiple-days"),
            options.stream().map(AnswerOption::getValue).toList());
        assertEquals(List.of("Half day", "Full day", "Several days"),
            options.stream().map(AnswerOption::getLabel).toList());
    }

    @Test
    void exposesThePathItsOptionsComeFrom()
    {
        assertEquals("/Categories",
            this.question("category", Map.of("optionsFrom", "/Categories")).getOptionsFrom());
    }

    @Test
    void exposesTheQuestionItsOptionsAreLimitedTo()
    {
        assertEquals("study/institutions",
            this.question("funded", Map.of("limitedTo", "study/institutions")).getLimitedTo());
    }

    @Test
    void toleratesMissingOptionalProperties()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/bare",
            "sling:resourceType", Question.RESOURCE_TYPE);
        final Question question = resource.adaptTo(Question.class);

        assertNotNull(question);
        assertNull(question.getText());
        assertNull(question.getDescription());
        assertNull(question.getDataType());
        assertEquals(0, question.getMinAnswers());
        assertEquals(1, question.getMaxAnswers());
        assertFalse(question.isRequired());
        assertFalse(question.isMultiple());
        assertNull(question.getMinValue());
        assertNull(question.getMaxValue());
        assertNull(question.getPattern());
        assertNull(question.getPatternMessage());
        assertNull(question.getOptionsFrom());
        assertNull(question.getLimitedTo());
        assertTrue(question.getOptions().isEmpty());
        assertNull(question.getDisplayMode());
        assertNull(question.getPurpose());
        assertNull(question.getExtractionPrompt());
    }

    @Test
    void exposesWhatAnswerExtractionNeeds()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/participants", Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE,
            "text", "How many participants will be recruited?",
            "displayMode", "number",
            "purpose", "Whether the sample size matches the statistical plan",
            "extractionPrompt", "Read the target number of participants out of the recruitment section"));
        final Question question = resource.adaptTo(Question.class);

        assertEquals("number", question.getDisplayMode());
        assertEquals("Whether the sample size matches the statistical plan", question.getPurpose());
        assertEquals("Read the target number of participants out of the recruitment section",
            question.getExtractionPrompt());
    }

    private Question question(final String name, final Map<String, Object> properties)
    {
        final Map<String, Object> all = new HashMap<>(properties);
        all.put("sling:resourceType", Question.RESOURCE_TYPE);
        return this.context.create().resource("/Schemas/schema/1.0/" + name, all).adaptTo(Question.class);
    }

    // The model is shown each option's description, so a description declared on a child must come through
    @Test
    void offersDeclaredOptionsWithTheirDescriptions()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/kind",
            "sling:resourceType", Question.RESOURCE_TYPE);
        this.option(resource, "prom", "prom", "PROM", "The patient's own health.");

        final OfferedOption offered = resource.adaptTo(Question.class).getOfferedOptions().get(0);

        assertEquals("prom", offered.value());
        assertEquals("PROM", offered.label());
        assertEquals("The patient's own health.", offered.description());
    }

    // Declared options come by defaultOrder, lower first; options without one count as 0 and keep their stored order
    @Test
    void offersDeclaredOptionsInTheirPlaces()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/size",
            "sling:resourceType", Question.RESOURCE_TYPE);
        this.context.create().resource(resource.getPath() + "/large", "sling:resourceType", AnswerOption.RESOURCE_TYPE,
            "value", "large", "defaultOrder", 2L);
        this.context.create().resource(resource.getPath() + "/small", "sling:resourceType", AnswerOption.RESOURCE_TYPE,
            "value", "small", "defaultOrder", 1L);
        this.option(resource, "first", "first", "First");
        this.option(resource, "second", "second", "Second");

        final List<OfferedOption> offered = resource.adaptTo(Question.class).getOfferedOptions();

        assertEquals(List.of("first", "second", "small", "large"),
            offered.stream().map(OfferedOption::value).toList());
    }

    @Test
    void offersADeclaredOptionWithItsCondition()
    {
        this.context.addModelsForClasses(SingleCondition.class);
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/size",
            "sling:resourceType", Question.RESOURCE_TYPE);
        this.option(resource, "small", "small", "Small");
        this.context.create().resource(resource.getPath() + "/small/cond:condition",
            "sling:resourceType", SingleCondition.RESOURCE_TYPE);

        final OfferedOption small = resource.adaptTo(Question.class).getOfferedOptions().get(0);

        assertInstanceOf(SingleCondition.class, small.condition());
    }

    // When optionsFrom is set, the options come from that path and any declared child is ignored
    @Test
    void offersTheOptionsAtThePathItNames()
    {
        this.context.create().resource("/Choices/data", Map.of("label", "Chart review",
            "description", "Reads records already held."));
        this.context.create().resource("/Choices/trial", Map.of("label", "Clinical trial"));
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/category", Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE,
            "optionsFrom", "/Choices"));
        this.option(resource, "leftover", "ignored", "Ignored");

        final List<OfferedOption> offered = resource.adaptTo(Question.class).getOfferedOptions();

        assertEquals(List.of("/Choices/data", "/Choices/trial"),
            offered.stream().map(OfferedOption::value).toList());
        assertEquals("Reads records already held.", offered.get(0).description());
        assertEquals("", offered.get(1).description());
    }

    // The schema editor may leave a cleared optionsFrom blank, which names no path
    @Test
    void offersItsDeclaredOptionsWhenOptionsFromIsBlank()
    {
        final Resource resource = this.context.create().resource("/Schemas/schema/1.0/category", Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE,
            "optionsFrom", " "));
        this.option(resource, "declared", "declared", "Declared");

        final List<OfferedOption> offered = resource.adaptTo(Question.class).getOfferedOptions();

        assertEquals(List.of("declared"), offered.stream().map(OfferedOption::value).toList());
    }

    // A retired item stays in the catalogue's tree, so a request that picked it can still be saved
    @Test
    void knowsAnItemOfItsCatalogueThatIsNoLongerOffered()
    {
        PropertyTagging.builder().inheritable(RETIRED).installIn(this.context);
        this.context.create().resource("/Choices/old", Map.of("label", "Retired", "tags", new String[] { RETIRED }));
        this.context.create().resource("/Choices/closed", Map.of("label", "Closed group", "tags",
            new String[] { RETIRED }));
        this.context.create().resource("/Choices/closed/leaf", Map.of("label", "Under a retired group"));
        this.context.create().resource("/Choices/group", Map.of("label", "A group, never an option"));
        this.context.create().resource("/Choices/group/live", Map.of("label", "Offered"));
        final Question question = this.context.create().resource("/Schemas/schema/1.0/category", Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE, "optionsFrom", "/Choices")).adaptTo(Question.class);

        assertTrue(question.isWithdrawnOption("/Choices/old"));
        assertTrue(question.isWithdrawnOption("/Choices/closed/leaf"));
        assertFalse(question.isWithdrawnOption("/Choices/group"));
        assertFalse(question.isWithdrawnOption("/Choices/group/live"));
        assertFalse(question.isWithdrawnOption("/Choices/gone"));
        assertFalse(question.isWithdrawnOption("/Elsewhere/old"));
        assertFalse(this.question("plain", Map.of()).isWithdrawnOption("/Choices/old"));
        assertFalse(this.question("blank", Map.of("optionsFrom", " ")).isWithdrawnOption("/Choices/old"));
    }

    // A request that picked a retired item still lists it, under its label, or its name when it has none
    @Test
    void givesARetiredItemOfItsCatalogueAsAnOption()
    {
        PropertyTagging.builder().inheritable(RETIRED).installIn(this.context);
        this.context.create().resource("/Choices/old", Map.of("label", "Retired", "description", "Closed in 2025.",
            "tags", new String[] { RETIRED }));
        this.context.create().resource("/Choices/nameless", Map.of("tags", new String[] { RETIRED }));
        final Question question = this.question("category", Map.of("optionsFrom", "/Choices"));

        assertEquals(new OfferedOption("/Choices/old", "Retired", "Closed in 2025."),
            question.findWithdrawnOption("/Choices/old"));
        assertEquals(new OfferedOption("/Choices/nameless", "nameless", ""),
            question.findWithdrawnOption("/Choices/nameless"));
        assertNull(question.findWithdrawnOption("/Choices/gone"));
    }

    private void option(final Resource question, final String name, final String value, final String label)
    {
        this.option(question, name, value, label, null);
    }

    private void option(final Resource question, final String name, final String value, final String label,
        final String description)
    {
        final Map<String, Object> properties = new HashMap<>();
        properties.put("sling:resourceType", AnswerOption.RESOURCE_TYPE);
        properties.put("value", value);
        properties.put("label", label);
        if (description != null) {
            properties.put("description", description);
        }
        this.context.create().resource(question.getPath() + "/" + name, properties);
    }

    @Test
    void isCompatibleWithAQuestionOfTheSameDataType()
    {
        final Question date = this.questionTaking("date", "start");

        assertTrue(date.isCompatibleWith(this.questionTaking("date", "end")));
        assertFalse(date.isCompatibleWith(this.questionTaking("text", "reason")));
    }

    @Test
    void isNotCompatibleWithAnotherKindOfPart()
    {
        final Content section = this.context.create().resource("/Schemas/schema/1.0/details",
            "sling:resourceType", Section.RESOURCE_TYPE).adaptTo(Content.class);

        assertFalse(this.questionTaking("date", "start").isCompatibleWith(section));
    }

    private Question questionTaking(final String dataType, final String name)
    {
        return this.context.create().resource("/Schemas/schema/1.0/" + name, Map.of(
            "sling:resourceType", Question.RESOURCE_TYPE, "dataType", dataType)).adaptTo(Question.class);
    }
}
