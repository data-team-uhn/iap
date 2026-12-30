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

import java.util.List;
import java.util.Map;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.schemas.models.AnswerOption;
import io.uhndata.iap.schemas.models.Question;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Answer}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AnswerTest
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private final SlingContext context = new SlingContext();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, Answer.class, Question.class,
            Extraction.class, AnswerOption.class);
    }

    @Test
    void exposesItsIdentifier()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/identified", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE,
            "jcr:uuid", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));

        assertEquals("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345", resource.adaptTo(Answer.class).getIdentifier());
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/answer",
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(Answer.class));
    }

    @Test
    void exposesAnswerProperties()
        throws RepositoryException
    {
        this.context.create().resource("/Schemas/schema/1.0/q1",
            SLING_RESOURCE_TYPE, Question.RESOURCE_TYPE, "text", "Does this involve human subjects?");
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/Schemas/schema/1.0/q1");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345")).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource("/Submissions/submission/answer", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE,
            "question", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345",
            "value", new String[]{ "yes" }));
        final Answer answer = resource.adaptTo(Answer.class);

        assertEquals("Does this involve human subjects?", answer.getQuestion().getText());
        assertArrayEquals(new String[]{ "yes" }, answer.getValue());
    }

    @Test
    void toleratesMissingOptionalProperties()
    {
        final Answer answer = createAnswer("bare");

        assertNull(answer.getQuestion());
        assertNull(answer.getValue());
        assertTrue(answer.getExtractions().isEmpty());
    }

    @Test
    void listsItsRunsInTheOrderTheyRan()
    {
        final Answer answer = createAnswer("participants");
        addRun(answer, "run0", "40");
        addRun(answer, "run1", "42");
        this.context.create().resource(answer.getPath() + "/upload", SLING_RESOURCE_TYPE, "nt:file");

        final List<Extraction> runs = readAnswer(answer).getExtractions();

        assertEquals(List.of(List.of("40"), List.of("42")), runs.stream().map(Extraction::getExtractedValues).toList());
    }

    @Test
    void keepsAModelsReadingOutOfTheValue()
    {
        final Answer answer = createAnswer("participants");
        addRun(answer, "run0", "42");

        assertNull(readAnswer(answer).getValue());
    }

    @Test
    void givesTheSubmittersValuesWithoutTheBlankOnes()
    {
        final Answer answer = createAnswer("sites", "Sunnybrook", "  ", "St Michael's");

        assertEquals(List.of("Sunnybrook", "St Michael's"), answer.getGivenValues());
    }

    @Test
    void givesNothingWithoutAValue()
    {
        assertEquals(List.of(), createAnswer("unanswered").getGivenValues());
    }

    private Answer createAnswer(final String name, final String... values)
    {
        final Map<String, Object> properties = values.length == 0 ? Map.of(SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE)
            : Map.of(SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "value", values);
        return this.context.create().resource("/Submissions/submission/" + name, properties).adaptTo(Answer.class);
    }

    private void addRun(final Answer answer, final String name, final String... values)
    {
        this.context.create().resource(answer.getPath() + "/" + name, Map.of(SLING_RESOURCE_TYPE,
            Extraction.RESOURCE_TYPE, Extraction.EXTRACTED_VALUES_PROPERTY, values));
    }

    /** Adapts the answer again, since a model keeps the values it had when it was adapted. */
    private Answer readAnswer(final Answer answer)
    {
        return this.context.resourceResolver().getResource(answer.getPath()).adaptTo(Answer.class);
    }
}
