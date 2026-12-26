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

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.schemas.models.FormItem;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartLink;

import static io.uhndata.iap.submissions.internal.DossierFixture.TYPE;
import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Unit tests for {@link AnswerCarrier}: which answers a follow-up starts with, and which links it refuses to follow.
 * The context is JCR-backed, since answers name their questions by REFERENCE.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AnswerCarrierTest
{
    private static final String SUPER_TYPE = "sling:resourceSuperType";

    private static final String STUDY = DossierFixture.STUDY_VERSION;

    private static final String AMENDMENT = "/Schemas/amendment/v1";

    private static final String START_DATE = "/details/startDate";

    private static final String REASON = "/details/more/reason";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    /** The paths of the schema parts whose condition does not hold; every other part applies. */
    private final Set<String> hidden = new HashSet<>();

    private final AnswerWriter writer = new AnswerWriter();

    private final ErrorLoggerService problems = Mockito.mock(ErrorLoggerService.class);

    private DossierFixture fixture;

    private AnswerCarrier carrier;

    private Resource original;

    private Resource followUp;

    @BeforeEach
    void setUp() throws Exception
    {
        ErrorLogger.setService(this.problems);
        this.fixture = DossierFixture.installIn(this.context);
        this.context.addModelsForClasses(Requirement.class, FormRequirement.class, FormItem.class, Section.class,
            Question.class, Answer.class);
        final ConditionEvaluator conditions = Mockito.mock(ConditionEvaluator.class);
        Mockito.when(conditions.applies(Mockito.any(), Mockito.any()))
            .thenAnswer(call -> !this.hidden.contains(((Content) call.getArgument(0)).getPath()));
        this.context.registerService(ConditionEvaluator.class, conditions);
        this.context.registerService(AnswerWriter.class, this.writer);
        this.carrier = this.context.registerInjectActivateService(AnswerCarrier.class);
        this.fixture.schemaVersion(AMENDMENT);
        for (final String version : List.of(STUDY, AMENDMENT)) {
            this.fixture.referenceable(version + "/details",
                Map.of(TYPE, FormRequirement.RESOURCE_TYPE, SUPER_TYPE, Requirement.RESOURCE_TYPE));
            this.fixture.referenceable(version + "/details/more",
                Map.of(TYPE, Section.RESOURCE_TYPE, SUPER_TYPE, FormItem.RESOURCE_TYPE));
            this.question(version + START_DATE, "date");
            this.question(version + REASON, "text");
        }
        final SubmissionRaiser raiser = new SubmissionRaiser();
        final Resource homepage = this.fixture.resource(DossierFixture.SUBMISSIONS);
        this.original = raiser.raise(homepage, "Caffeine and code quality", STUDY);
        this.followUp = raiser.raise(homepage, "Caffeine and code quality, amended", AMENDMENT);
        this.context.resourceResolver().commit();
    }

    @AfterEach
    void stopRecordingProblems()
    {
        ErrorLogger.unsetService(this.problems);
    }

    @Test
    void carriesTheOriginalsAnswerToALinkedQuestion() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver(START_DATE);

        assertEquals(Map.of(AMENDMENT + START_DATE, List.of("2026-01-05")), this.answersOf(this.followUp));
    }

    @Test
    void carriesEveryValueOfAnAnswerInASection() throws Exception
    {
        this.answer(this.original, STUDY + REASON, "Caffeine", "Code");

        this.carryOver(REASON);

        assertEquals(Map.of(AMENDMENT + REASON, List.of("Caffeine", "Code")), this.answersOf(this.followUp));
    }

    @Test
    void carriesNothingToAQuestionWithoutALink() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver(REASON);

        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void carriesAnAnswerToAQuestionThatDoesNotApplyYet() throws Exception
    {
        this.hidden.add(AMENDMENT + START_DATE);
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver(START_DATE);

        assertEquals(Map.of(AMENDMENT + START_DATE, List.of("2026-01-05")), this.answersOf(this.followUp));
    }

    @Test
    void carriesNothingFromAQuestionTheOriginalIsNotAsked() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.hidden.add(STUDY + START_DATE);

        this.carryOver(START_DATE);

        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void carriesNothingTheOriginalLeftEmpty() throws Exception
    {
        this.writer.createEmpty(this.original, this.fixture.resource(STUDY + START_DATE).adaptTo(Question.class));
        this.answer(this.original, STUDY + REASON);

        this.carryOver(START_DATE, REASON);

        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void keepsAnAnswerTheFollowUpAlreadyHas() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.answer(this.followUp, AMENDMENT + START_DATE, "2026-02-01");

        this.carryOver(START_DATE);

        assertEquals(Map.of(AMENDMENT + START_DATE, List.of("2026-02-01")), this.answersOf(this.followUp));
    }

    @Test
    void fillsAnEmptyAnswerTheFollowUpAlreadyHas() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.writer.createEmpty(this.followUp, this.fixture.resource(AMENDMENT + START_DATE).adaptTo(Question.class));

        this.carryOver(START_DATE);

        assertEquals(List.of(List.of("2026-01-05")), this.followUp.adaptTo(Submission.class).getAnswers().stream()
            .map(answer -> List.of(answer.getValue())).toList());
    }

    @Test
    void carriesNoExtractionRuns() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        final Resource answer = this.original.getChildren().iterator().next();
        this.context.resourceResolver().create(answer, "run", Map.of("jcr:primaryType", "sub:Extraction"));

        this.carryOver(START_DATE);

        assertEquals(List.of(), this.followUp.adaptTo(Submission.class).getAnswers().get(0).getExtractions());
    }

    @Test
    void recordsALinkBetweenQuestionsOfDifferentDataTypesAndCarriesNothing() throws Exception
    {
        this.question(AMENDMENT + "/details/count", "long");
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver(this.link("/details/count", START_DATE));

        this.assertRecorded(AMENDMENT + "/details/count");
        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void recordsALinkFromAQuestionToSomethingElse() throws Exception
    {
        this.carryOver(this.link(REASON, "/details"));

        this.assertRecorded(AMENDMENT + REASON);
    }

    @Test
    void leavesLinksOnOtherKindsOfPartToTheirCarriers() throws Exception
    {
        this.carryOver(this.link("/details", "/details"));

        Mockito.verifyNoInteractions(this.problems);
        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    /** Carries over along links between the questions at the same paths in both schema versions. */
    private void carryOver(final String... linked) throws PersistenceException
    {
        this.carryOver(List.of(linked).stream().map(path -> this.link(path, path)).toArray(PartLink[]::new));
    }

    private void carryOver(final PartLink... links) throws PersistenceException
    {
        this.carrier.carryOver(this.followUp, this.original.adaptTo(Submission.class), List.of(links));
        this.context.resourceResolver().commit();
    }

    private PartLink link(final String part, final String source)
    {
        return new PartLink(this.fixture.resource(AMENDMENT + part).adaptTo(Content.class),
            this.fixture.resource(STUDY + source).adaptTo(Content.class));
    }

    private void assertRecorded(final String question)
    {
        Mockito.verify(this.problems).logProblem(Mockito.anyString(),
            Mockito.argThat(logged -> logged != null && question.equals(logged.getSubject())));
    }

    private void answer(final Resource submission, final String question, final String... values)
        throws PersistenceException
    {
        this.writer.store(submission, this.fixture.resource(question).adaptTo(Question.class), values);
    }

    private Map<String, List<String>> answersOf(final Resource submission)
    {
        return submission.adaptTo(Submission.class).getAnswersByQuestion();
    }

    private void question(final String path, final String dataType) throws PersistenceException, RepositoryException
    {
        this.fixture.referenceable(path,
            Map.of(TYPE, Question.RESOURCE_TYPE, SUPER_TYPE, FormItem.RESOURCE_TYPE, "dataType", dataType));
    }
}
