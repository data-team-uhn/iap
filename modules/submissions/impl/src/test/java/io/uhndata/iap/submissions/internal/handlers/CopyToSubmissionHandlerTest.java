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
package io.uhndata.iap.submissions.internal.handlers;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link CopyToSubmissionHandler}: that the answers to questions naming a submission property become
 * that property, and that no answer overwrites what the platform keeps on a submission.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CopyToSubmissionHandlerTest
{
    private static final String TYPE = "sling:resourceType";

    private static final String VERSION_PATH = "/Schemas/study/v1";

    private static final String SUBMISSION_PATH = "/Submissions/ab/cd/ef/aStudy";

    private static final String TITLE = "title";

    // JCR-backed, for the answers to reference their questions
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private CopyToSubmissionHandler handler;

    private Resource target;

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, Entity.class, EntityPart.class, Question.class, Answer.class,
            Submission.class);
        this.context.registerService(ConditionEvaluator.class, Mockito.mock(ConditionEvaluator.class));
        this.handler = this.context.registerInjectActivateService(new CopyToSubmissionHandler());
        this.context.create().resource(VERSION_PATH, Map.of(TYPE, "sch/SchemaVersion"));
        this.context.create().resource(VERSION_PATH + "/study", Map.of(TYPE, "sch/FormRequirement"));
        this.target = this.context.create().resource(SUBMISSION_PATH, Map.of(TYPE, Submission.RESOURCE_TYPE,
            "tags", new String[] {"draft"}));
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(CopyToSubmissionHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void namesTheSubmissionAfterTheAnswersThatNameIt() throws Exception
    {
        answer(question("studyTitle", TITLE), "Ventilation before, during and after COVID");
        answer(question("pi", "pi"), "Dr. Missirlis", "MD");
        answer(question("summary", null), "Not a name");

        this.handler.execute(context());

        assertEquals("Ventilation before, during and after COVID", property(TITLE));
        assertEquals("Dr. Missirlis; MD", property("pi"));
        assertFalse(current().containsKey("summary"));
    }

    @Test
    void clearsWhatAnAnswerTheSaveClearedNamed() throws Exception
    {
        modify(TITLE, "An earlier title");
        answer(question("studyTitle", TITLE));

        this.handler.execute(saving(Map.of("study/studyTitle", "")));

        assertFalse(current().containsKey(TITLE));
    }

    // As an empty answer the save only created, which a submission named before such a question has
    @Test
    void keepsWhatAnAnswerMerelyEmptyNamed() throws Exception
    {
        modify(TITLE, "An earlier title");
        answer(question("studyTitle", TITLE));

        this.handler.execute(saving(Map.of("study/summary", "Something else")));

        assertEquals("An earlier title", property(TITLE));
    }

    @Test
    void neverOverwritesWhatThePlatformKeeps() throws Exception
    {
        answer(question("lifecycle", "tags"), "approved");
        answer(question("namespaced", "jcr:title"), "Taken over");

        this.handler.execute(context());

        assertEquals("draft", current().get("tags", new String[0])[0]);
        assertFalse(current().containsKey("jcr:title"));
    }

    @Test
    void skipsAnAnswerWhoseQuestionIsGone() throws Exception
    {
        this.context.create().resource(SUBMISSION_PATH + "/orphan", Map.of(TYPE, Answer.RESOURCE_TYPE,
            "value", new String[] {"Lost"}));

        this.handler.execute(context());

        assertFalse(current().containsKey(TITLE));
    }

    @Test
    void appliesOnlyToSubmissions()
    {
        final Resource elsewhere = this.context.create().resource("/Submissions", Map.of(TYPE, "sub/Homepage"));

        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(RecordingTaskContext.aimedAt(elsewhere).build()));
    }

    private Resource question(final String name, final String property)
    {
        final Map<String, Object> fields = new HashMap<>(Map.of(TYPE, Question.RESOURCE_TYPE, "text", name));
        if (property != null) {
            fields.put(CopyToSubmissionHandler.SUBMISSION_PROPERTY, property);
        }
        return this.context.create().resource(VERSION_PATH + "/study/" + name, fields);
    }

    private void answer(final Resource question, final String... values)
    {
        final Resource answer = this.context.create().resource(SUBMISSION_PATH + "/" + question.getName(),
            Map.of(TYPE, Answer.RESOURCE_TYPE, "value", values));
        try {
            Objects.requireNonNull(answer.adaptTo(Node.class)).setProperty("question",
                Objects.requireNonNull(question.adaptTo(Node.class)));
            this.context.resourceResolver().commit();
        } catch (final RepositoryException | PersistenceException e) {
            throw new IllegalStateException(e);
        }
    }

    private void modify(final String property, final Object value)
    {
        try {
            Objects.requireNonNull(this.target.adaptTo(Node.class)).setProperty(property, (String) value);
            this.context.resourceResolver().commit();
        } catch (final RepositoryException | PersistenceException e) {
            throw new IllegalStateException(e);
        }
    }

    private String property(final String name)
    {
        return current().get(name, String.class);
    }

    private ValueMap current()
    {
        return Objects.requireNonNull(this.context.resourceResolver().getResource(SUBMISSION_PATH)).getValueMap();
    }

    private RecordingTaskContext context()
    {
        return saving(Map.of());
    }

    private RecordingTaskContext saving(final Map<String, Object> payload)
    {
        return RecordingTaskContext.aimedAt(this.target).forEvent("save", payload).build();
    }
}
