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

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.FormItem;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartLink;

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
    private static final String STUDY = CarryOverFixture.STUDY;

    private static final String AMENDMENT = CarryOverFixture.AMENDMENT;

    private static final String START_DATE = "/details/startDate";

    private static final String REASON = "/details/more/reason";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final AnswerWriter writer = new AnswerWriter();

    private CarryOverFixture fixture;

    private AnswerCarrier carrier;

    private Resource original;

    private Resource followUp;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = CarryOverFixture.installIn(this.context);
        this.original = this.fixture.original();
        this.followUp = this.fixture.followUp();
        this.context.addModelsForClasses(Requirement.class, FormRequirement.class, FormItem.class, Section.class,
            Question.class, Answer.class);
        this.context.registerService(AnswerWriter.class, this.writer);
        this.carrier = this.context.registerInjectActivateService(AnswerCarrier.class);
        for (final String version : List.of(STUDY, AMENDMENT)) {
            this.fixture.addPart(version + "/details", FormRequirement.RESOURCE_TYPE, Requirement.RESOURCE_TYPE);
            this.fixture.addPart(version + "/details/more", Section.RESOURCE_TYPE, FormItem.RESOURCE_TYPE);
            this.question(version + START_DATE, "date");
            this.question(version + REASON, "text");
        }
    }

    @AfterEach
    void stopRecordingProblems()
    {
        this.fixture.uninstall();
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
        this.fixture.hide(AMENDMENT + START_DATE);
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");

        this.carryOver(START_DATE);

        assertEquals(Map.of(AMENDMENT + START_DATE, List.of("2026-01-05")), this.answersOf(this.followUp));
    }

    @Test
    void carriesNothingFromAQuestionTheOriginalIsNotAsked() throws Exception
    {
        this.answer(this.original, STUDY + START_DATE, "2026-01-05");
        this.fixture.hide(STUDY + START_DATE);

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

        this.carryOver(this.fixture.link("/details/count", START_DATE));

        this.fixture.assertProblemRecordedAbout(AMENDMENT + "/details/count");
        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    @Test
    void recordsALinkFromAQuestionToSomethingElse() throws Exception
    {
        this.carryOver(this.fixture.link(REASON, "/details"));

        this.fixture.assertProblemRecordedAbout(AMENDMENT + REASON);
    }

    @Test
    void leavesLinksOnOtherKindsOfPartToTheirCarriers() throws Exception
    {
        this.carryOver(this.fixture.link("/details", "/details"));

        this.fixture.assertNoProblemRecorded();
        assertEquals(Map.of(), this.answersOf(this.followUp));
    }

    /** Carries over along links between the questions at the same paths in both schema versions. */
    private void carryOver(final String... linked) throws PersistenceException
    {
        this.carryOver(List.of(linked).stream().map(path -> this.fixture.link(path, path)).toArray(PartLink[]::new));
    }

    private void carryOver(final PartLink... links) throws PersistenceException
    {
        this.fixture.carryOver(this.carrier, links);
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
        this.fixture.addPart(path, Question.RESOURCE_TYPE, FormItem.RESOURCE_TYPE);
        this.fixture.resource(path).adaptTo(ModifiableValueMap.class).put("dataType", dataType);
        this.context.resourceResolver().commit();
    }
}
