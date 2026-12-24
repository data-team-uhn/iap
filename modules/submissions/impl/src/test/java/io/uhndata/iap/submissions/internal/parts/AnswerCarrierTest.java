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
package io.uhndata.iap.submissions.internal.parts;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;
import io.uhndata.iap.schemas.models.FormItem;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.tags.testing.PropertyTagging;
import io.uhndata.iap.utils.ReferenceUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * Unit tests for {@link AnswerCarrier}: which answers a follow-up starts with, and which links it refuses to follow.
 * The context is JCR-backed, since answers name their questions and links name their parts by REFERENCE.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AnswerCarrierTest
{
    private static final String TYPE = "sling:resourceType";

    private static final String SUPER_TYPE = "sling:resourceSuperType";

    private static final String DATA_TYPE = "dataType";

    private static final String STUDY = "/Schemas/study/v1";

    private static final String AMENDMENT = "/Schemas/amendment/v1";

    private static final String START_DATE = "/details/startDate";

    private static final String REASON = "/details/more/reason";

    private static final String NEW_DATE = "/details/newDate";

    private static final String COUNT = "/details/count";

    private static final String FROM_FORM = "/details/fromForm";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final AnswerWriter writer = new AnswerWriter();

    private final AnswerCarrier carrier = new AnswerCarrier(this.writer);

    private Resource original;

    private Resource followUp;

    @BeforeEach
    void setUp() throws Exception
    {
        this.context.addModelsForClasses(Content.class, Entity.class, Schema.class, SchemaVersion.class,
            Requirement.class, FormRequirement.class, FormItem.class, Section.class, Question.class, Submission.class,
            Answer.class);
        PropertyTagging.installIn(this.context);
        LinkServices.installIn(this.context).defineInternal("carriesOver");
        this.context.create().resource("/Submissions");
        this.schema("/Schemas/study");
        this.question(STUDY + START_DATE, "date");
        this.question(STUDY + REASON, "text");
        this.schema("/Schemas/amendment");
        this.question(AMENDMENT + START_DATE, "date");
        this.question(AMENDMENT + REASON, "text");
        this.question(AMENDMENT + NEW_DATE, "date");
        this.question(AMENDMENT + COUNT, "long");
        this.question(AMENDMENT + FROM_FORM, "text");
        this.carries(AMENDMENT + START_DATE, STUDY + START_DATE);
        this.carries(AMENDMENT + REASON, STUDY + REASON);
        this.carries(AMENDMENT + COUNT, STUDY + START_DATE);
        this.carries(AMENDMENT + FROM_FORM, STUDY + "/details");
        final SubmissionRaiser raiser = new SubmissionRaiser();
        this.original = raiser.raise(this.resource("/Submissions"), "Caffeine and code quality", STUDY);
        this.followUp = raiser.raise(this.resource("/Submissions"), "Caffeine and code quality, amended", AMENDMENT);
        ReferenceUtils.setReference(this.followUp, "follows", this.original);
        this.context.resourceResolver().commit();
    }

    @Test
    void carriesTheOriginalsAnswerToALinkedQuestion() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver();

        assertEquals(List.of("2026-01-05"), this.answersOf(this.followUp).get(AMENDMENT + START_DATE));
    }

    @Test
    void carriesEveryValueOfAnAnswerInASection() throws Exception
    {
        this.answer(this.original, STUDY + REASON, "Caffeine", "Code");

        this.carryOver();

        assertEquals(List.of("Caffeine", "Code"), this.answersOf(this.followUp).get(AMENDMENT + REASON));
    }

    @Test
    void carriesNothingToAQuestionWithoutALink() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver();

        assertFalse(this.answersOf(this.followUp).containsKey(AMENDMENT + NEW_DATE));
    }

    @Test
    void carriesNothingTheOriginalLeftUnanswered() throws Exception
    {
        this.carryOver();

        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void carriesNothingFromAnEmptyAnswer() throws Exception
    {
        this.writer.createEmpty(this.resource(this.original.getPath()),
            this.resource(STUDY + START_DATE).adaptTo(Question.class));
        this.context.resourceResolver().commit();

        this.carryOver();

        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void carriesNothingFromAClearedAnswer() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE);

        this.carryOver();

        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void carriesOneAnswerWhenTheOriginalHasTwoToOneQuestion() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.answer(this.original, STUDY + START_DATE, "2026-03-03");

        this.carryOver();

        assertEquals(1, this.resource(this.followUp.getPath()).adaptTo(Submission.class).getAnswers().size());
    }

    @Test
    void keepsAnAnswerTheFollowUpAlreadyHas() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.answer(this.followUp, AMENDMENT + START_DATE, "2026-02-01");

        this.carryOver();

        assertEquals(List.of("2026-02-01"), this.answersOf(this.followUp).get(AMENDMENT + START_DATE));
    }

    @Test
    void carriesNoExtractionRuns() throws Exception
    {
        final Resource answer = this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.context.resourceResolver().create(answer, "run", Map.of("jcr:primaryType", "sub:Extraction"));
        this.context.resourceResolver().commit();

        this.carryOver();

        final Answer carried = this.answerTo(this.followUp, AMENDMENT + START_DATE);
        assertEquals(List.of(), carried.getExtractions());
    }

    @Test
    void carriesNothingAcrossDataTypes() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver();

        assertFalse(this.answersOf(this.followUp).containsKey(AMENDMENT + COUNT));
    }

    @Test
    void recordsALinkBetweenQuestionsOfDifferentDataTypes() throws Exception
    {
        final ErrorLoggerService recorder = this.recordProblems();
        try {
            this.carryOver();

            Mockito.verify(recorder).logProblem(Mockito.anyString(),
                Mockito.argThat(logged -> isAbout(logged, AMENDMENT + COUNT)));
        } finally {
            ErrorLogger.unsetService(recorder);
        }
    }

    @Test
    void recordsALinkToSomethingOtherThanAQuestion() throws Exception
    {
        final ErrorLoggerService recorder = this.recordProblems();
        try {
            this.carryOver();

            Mockito.verify(recorder).logProblem(Mockito.anyString(),
                Mockito.argThat(logged -> isAbout(logged, AMENDMENT + FROM_FORM)));
            assertFalse(this.answersOf(this.followUp).containsKey(AMENDMENT + FROM_FORM));
        } finally {
            ErrorLogger.unsetService(recorder);
        }
    }

    private void carryOver() throws PersistenceException
    {
        this.carrier.carryOver(this.resource(this.followUp.getPath()), this.resource(this.original.getPath()));
        this.context.resourceResolver().commit();
    }

    private ErrorLoggerService recordProblems()
    {
        final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);
        ErrorLogger.setService(recorder);
        return recorder;
    }

    private static boolean isAbout(final ErrorContext logged, final String path)
    {
        return logged != null && path.equals(logged.getSubject());
    }

    private Resource answer(final Resource submission, final String question, final String... values)
        throws PersistenceException
    {
        final Resource answer = this.writer.create(this.resource(submission.getPath()),
            this.resource(question).adaptTo(Question.class), values);
        this.context.resourceResolver().commit();
        return answer;
    }

    private Map<String, List<String>> answersOf(final Resource submission)
    {
        return this.resource(submission.getPath()).adaptTo(Submission.class).getAnswers().stream()
            .collect(Collectors.toMap(answer -> answer.getQuestion().getPath(), answer -> List.of(answer.getValue())));
    }

    private Answer answerTo(final Resource submission, final String question)
    {
        return this.resource(submission.getPath()).adaptTo(Submission.class).getAnswers().stream()
            .filter(answer -> question.equals(answer.getQuestion().getPath()))
            .findFirst()
            .orElseThrow();
    }

    private void schema(final String path) throws PersistenceException, RepositoryException
    {
        this.referenceable(path, Map.of(TYPE, Schema.RESOURCE_TYPE, "title", "A schema"));
        this.referenceable(path + "/v1", Map.of(TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0",
            "tags", new String[] { "active" }));
        this.referenceable(path + "/v1/details",
            Map.of(TYPE, FormRequirement.RESOURCE_TYPE, SUPER_TYPE, Requirement.RESOURCE_TYPE));
        this.referenceable(path + "/v1/details/more",
            Map.of(TYPE, Section.RESOURCE_TYPE, SUPER_TYPE, FormItem.RESOURCE_TYPE));
    }

    private void question(final String path, final String dataType) throws PersistenceException, RepositoryException
    {
        this.referenceable(path,
            Map.of(TYPE, Question.RESOURCE_TYPE, SUPER_TYPE, FormItem.RESOURCE_TYPE, DATA_TYPE, dataType));
    }

    private void carries(final String part, final String from) throws PersistenceException
    {
        this.resource(part).adaptTo(Linkable.class).addLink(this.resource(from).adaptTo(Content.class),
            "carriesOver", null);
        this.context.resourceResolver().commit();
    }

    private void referenceable(final String path, final Map<String, Object> properties)
        throws PersistenceException, RepositoryException
    {
        final Resource resource = this.context.create().resource(path, properties);
        resource.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
    }

    private Resource resource(final String path)
    {
        return this.context.resourceResolver().getResource(path);
    }
}
