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
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.models.FormItem;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.utils.VersioningUtils;

/**
 * Carries answers over to a follow-up. Each of its questions linked to a question of the original's version starts
 * with the original's answer: its values, never its extraction runs. Every linked question is carried, whether or not
 * it applies yet, since the follow-up's conditions may read the answers carried. A link to a part that takes a
 * different kind of answer is a mistake in the schema, and is recorded rather than followed.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = PartCarrier.class)
public class AnswerCarrier implements PartCarrier
{
    private static final Logger LOGGER = LoggerFactory.getLogger(AnswerCarrier.class);

    /** The link type joining a part of a follow-up's schema to the part of the original's it starts from. */
    private static final String CARRIES_OVER_LINK_TYPE = "carriesOver";

    private final AnswerWriter writer;

    /**
     * Builds the carrier.
     *
     * @param writer creates the follow-up's answers
     */
    @Activate
    public AnswerCarrier(@Reference final AnswerWriter writer)
    {
        this.writer = writer;
    }

    @Override
    public void carryOver(final Resource followUp, final Resource original) throws PersistenceException
    {
        final Submission model = asSubmission(followUp);
        final Map<String, Answer> originalAnswers = answersByQuestion(asSubmission(original));
        final Set<String> answered = answersByQuestion(model).keySet();
        for (final Question question : questionsOf(model.getSchemaVersion())) {
            if (!answered.contains(question.getPath())) {
                this.carryInto(followUp, question, originalAnswers);
            }
        }
    }

    /**
     * Gives a question of the follow-up the original's answer to the question its link points at, if there is one.
     *
     * @param followUp the follow-up
     * @param question a question of its schema version that has no answer yet
     * @param originalAnswers the original's answers, by the path of their question
     * @throws PersistenceException when the answer cannot be written
     */
    private void carryInto(final Resource followUp, final Question question, final Map<String, Answer> originalAnswers)
        throws PersistenceException
    {
        final Content source = sourceOf(question);
        if (source == null) {
            return;
        }
        if (!takesTheSameAnswer(question, source)) {
            reportMismatch(question, source);
            return;
        }
        final Answer answer = originalAnswers.get(source.getPath());
        final String[] values = answer == null ? null : answer.getValue();
        if (values != null && values.length > 0) {
            VersioningUtils.checkOut(followUp);
            this.writer.create(followUp, question, values);
        }
    }

    /**
     * The part of the original's schema version a question carries over from.
     *
     * @param question a question of the follow-up's schema version
     * @return the part its {@code carriesOver} link points at; {@code null} when it has no such link, or that part was
     *         deleted
     */
    private static Content sourceOf(final Question question)
    {
        return Objects.requireNonNull(question.as(Linkable.class), "Any content holds links")
            .getLinks(CARRIES_OVER_LINK_TYPE).stream()
            // The link type is internal, so each of its links points at content in the repository
            .map(InternalLink.class::cast)
            .map(InternalLink::getDestination)
            .filter(Objects::nonNull)
            .findFirst()
            .orElse(null);
    }

    /**
     * Whether a part holds an answer a question can start from: it is a question taking the same type of answer.
     *
     * @param question the follow-up's question
     * @param source the part its link points at
     * @return {@code true} when the source is a question with the same {@code dataType}
     */
    private static boolean takesTheSameAnswer(final Question question, final Content source)
    {
        final Question sourceQuestion = source.isOfType(Question.RESOURCE_TYPE) ? source.as(Question.class) : null;
        return sourceQuestion != null && Objects.equals(question.getDataType(), sourceQuestion.getDataType());
    }

    private static void reportMismatch(final Question question, final Content source)
    {
        LOGGER.warn("Question {} carries over from {}, which does not take the same type of answer",
            question.getPath(), source.getPath());
        ErrorLogger.logProblem("A carriesOver link joins a question to a part it cannot take its answer from",
            ErrorContext.of(AnswerCarrier.class, "carryOver").about(question.getPath())
                .with("source", source.getPath()));
    }

    /**
     * Every question of a schema version, in schema order, whatever its conditions say.
     *
     * @param version the schema version
     * @return its questions, in every form and section
     */
    private static List<Question> questionsOf(final SchemaVersion version)
    {
        return version.getFormRequirements().stream()
            .flatMap(form -> form.getChildren().stream())
            .flatMap(AnswerCarrier::questionsIn)
            .toList();
    }

    private static Stream<Question> questionsIn(final FormItem item)
    {
        return item instanceof final Section section
            ? section.getChildren().stream().flatMap(AnswerCarrier::questionsIn)
            : Stream.of(item).filter(Question.class::isInstance).map(Question.class::cast);
    }

    /**
     * A submission's answers, by the path of the question each answers. Of two answers to one question, the first in
     * stored order is kept.
     *
     * @param submission the submission
     * @return its answers, by question path
     */
    private static Map<String, Answer> answersByQuestion(final Submission submission)
    {
        return submission.getAnswers().stream()
            .flatMap(answer -> Optional.ofNullable(answer.getQuestion())
                .map(question -> Map.entry(question.getPath(), answer)).stream())
            .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (first, second) -> first));
    }

    private static Submission asSubmission(final Resource submission)
    {
        return Objects.requireNonNull(submission.adaptTo(Submission.class), "Only a submission has answers");
    }
}
