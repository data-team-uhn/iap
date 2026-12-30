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
    private static final String QUESTION_ID = "0b6f3c1e-1d2b-4a7e-8c3f-abcdef012345";

    private final SlingContext context = new SlingContext();

    private int answers;

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, Answer.class, Question.class,
            AnswerOption.class, Extraction.class);
    }

    @Test
    void exposesItsIdentifier()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/identified", Map.of(
            "sling:resourceType", Answer.RESOURCE_TYPE,
            "jcr:uuid", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345"));

        assertEquals("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345", resource.adaptTo(Answer.class).getIdentifier());
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/answer",
            "sling:resourceType", Answer.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(Answer.class));
    }

    @Test
    void exposesAnswerProperties()
        throws RepositoryException
    {
        this.context.create().resource("/Schemas/schema/1.0/q1",
            "sling:resourceType", Question.RESOURCE_TYPE, "text", "Does this involve human subjects?");
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/Schemas/schema/1.0/q1");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier("6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345")).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource("/Submissions/submission/answer", Map.of(
            "sling:resourceType", Answer.RESOURCE_TYPE,
            "question", "6f1c1e6a-9d2b-4a7e-8c3f-abcdef012345",
            "value", new String[]{ "yes" }));
        final Answer answer = resource.adaptTo(Answer.class);

        assertEquals("Does this involve human subjects?", answer.getQuestion().getText());
        assertArrayEquals(new String[]{ "yes" }, answer.getValue());
    }

    @Test
    void readsEachPickedOptionByItsLabelAndAnyOtherValueAsStored() throws RepositoryException
    {
        askedAt("/Schemas/schema/1.0/kind");
        this.context.create().resource("/Schemas/schema/1.0/kind/sick", Map.of(
            "sling:resourceType", AnswerOption.RESOURCE_TYPE, "value", "sick", "label", "Sick leave"));

        assertEquals("Sick leave, a day out", answering(new String[]{ "sick", "a day out" }).getDisplayValue());
    }

    @Test
    void readsNothingForAnAnswerWithoutAValue() throws RepositoryException
    {
        askedAt("/Schemas/schema/1.0/kind");

        assertNull(answering(new String[0]).getDisplayValue());
        assertNull(answering(null).getDisplayValue());
    }

    @Test
    void readsNothingForAnAnswerWhoseQuestionIsGone()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/answer", Map.of(
            "sling:resourceType", Answer.RESOURCE_TYPE, "value", new String[]{ "sick" }));

        assertNull(resource.adaptTo(Answer.class).getDisplayValue());
    }

    @Test
    void toleratesMissingOptionalProperties()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/bare",
            "sling:resourceType", Answer.RESOURCE_TYPE);
        final Answer answer = resource.adaptTo(Answer.class);

        assertNotNull(answer);
        assertNull(answer.getQuestion());
        assertNull(answer.getValue());
        assertTrue(answer.getExtractions().isEmpty());
        assertNull(answer.getLatestExtraction());
    }

    @Test
    void listsExtractionRunsInTheOrderTheyRan()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/participants",
            "sling:resourceType", Answer.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/participants/extraction0", Map.of(
            "sling:resourceType", Extraction.RESOURCE_TYPE, "extractedAnswer", "40"));
        this.context.create().resource("/Submissions/submission/participants/extraction1", Map.of(
            "sling:resourceType", Extraction.RESOURCE_TYPE, "extractedAnswer", "42"));
        // An answer may hold other children too, and those are not extractions
        this.context.create().resource("/Submissions/submission/participants/upload",
            "sling:resourceType", "nt:file");
        final Answer answer = resource.adaptTo(Answer.class);

        final List<Extraction> extractions = answer.getExtractions();

        assertEquals(2, extractions.size());
        assertEquals("40", extractions.get(0).getExtractedAnswer());
        // The newest run is the last, and it is the one a submitter is shown
        assertEquals("42", answer.getLatestExtraction().getExtractedAnswer());
    }

    @Test
    void keepsAnUnapprovedExtractionOutOfTheValue()
    {
        final Resource resource = this.context.create().resource("/Submissions/submission/participants",
            "sling:resourceType", Answer.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/participants/extraction0", Map.of(
            "sling:resourceType", Extraction.RESOURCE_TYPE, "extractedAnswer", "42"));
        final Answer answer = resource.adaptTo(Answer.class);

        // The submitter has not accepted it, so the answer is still unanswered
        assertNull(answer.getValue());
        assertEquals("42", answer.getLatestExtraction().getExtractedAnswer());
        assertNull(answer.getLatestExtraction().getEditDistance());
    }

    /** Puts a question at a path, which an answer's question reference resolves to. */
    private void askedAt(final String path) throws RepositoryException
    {
        this.context.create().resource(path, "sling:resourceType", Question.RESOURCE_TYPE);
        final Node question = Mockito.mock(Node.class);
        Mockito.when(question.getPath()).thenReturn(path);
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(QUESTION_ID)).thenReturn(question);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
    }

    /** An answer to the question {@link #askedAt} placed, holding the given values. */
    private Answer answering(final String[] values)
    {
        final Map<String, Object> properties = new HashMap<>(Map.of(
            "sling:resourceType", Answer.RESOURCE_TYPE, "question", QUESTION_ID));
        if (values != null) {
            properties.put("value", values);
        }
        return this.context.create().resource("/Submissions/submission/answer" + this.answers++, properties)
            .adaptTo(Answer.class);
    }
}
