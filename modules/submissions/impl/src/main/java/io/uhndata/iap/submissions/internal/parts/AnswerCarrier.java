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
import java.util.stream.Collectors;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.internal.ApplicableItems;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCarrier;
import io.uhndata.iap.submissions.spi.PartLink;

/**
 * Carries answers over to a follow-up. Each of its questions linked to a question of the original's version starts
 * with the original's answer: its values, never its extraction runs. A link to a part that takes a different kind of
 * answer is a mistake in the schema, and is recorded rather than followed.
 *
 * <p>Every linked question is carried, whether or not it applies yet, since the follow-up's conditions may read the
 * answers carried. An answer to a question the original is not asked does not count there, so it is not carried.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = PartCarrier.class)
public class AnswerCarrier implements PartCarrier
{
    private static final Logger LOGGER = LoggerFactory.getLogger(AnswerCarrier.class);

    private final ConditionEvaluator conditions;

    private final AnswerWriter writer;

    /**
     * Builds the carrier.
     *
     * @param conditions decides which questions the original is asked
     * @param writer writes the follow-up's answers
     */
    @Activate
    public AnswerCarrier(@Reference final ConditionEvaluator conditions, @Reference final AnswerWriter writer)
    {
        this.conditions = conditions;
        this.writer = writer;
    }

    @Override
    public void carryOver(final Resource followUp, final Submission original, final List<PartLink> links)
        throws PersistenceException
    {
        final Map<String, List<String>> given = this.answersGivenIn(original);
        final Map<String, List<String>> kept =
            Objects.requireNonNull(followUp.adaptTo(Submission.class), "Only a submission has answers")
                .getAnswersByQuestion();
        for (final PartLink link : links) {
            if (!link.part().isOfType(Question.RESOURCE_TYPE)) {
                continue;
            }
            final Question question = asQuestion(link.part());
            if (!takesTheSameAnswer(question, link.source())) {
                reportMismatch(link);
            } else if (valuesFor(question, kept).isEmpty()) {
                this.fill(followUp, question, valuesFor(link.source(), given));
            }
        }
    }

    private void fill(final Resource followUp, final Question question, final List<String> values)
        throws PersistenceException
    {
        if (!values.isEmpty()) {
            this.writer.store(followUp, question, values.toArray(String[]::new));
        }
    }

    /** The answers that count in a submission, by the path of their question: those to questions it is asked. */
    private Map<String, List<String>> answersGivenIn(final Submission submission)
    {
        final Map<String, List<String>> stored = submission.getAnswersByQuestion();
        return ApplicableItems.getQuestions(submission, this.conditions).stream()
            .collect(Collectors.toMap(Question::getPath, question -> valuesFor(question, stored)));
    }

    private static List<String> valuesFor(final Content question, final Map<String, List<String>> answers)
    {
        return answers.getOrDefault(question.getPath(), List.of());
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
        return source.isOfType(Question.RESOURCE_TYPE)
            && Objects.equals(question.getDataType(), asQuestion(source).getDataType());
    }

    private static Question asQuestion(final Content part)
    {
        return Objects.requireNonNull(part.as(Question.class), "A question adapts to its model");
    }

    private static void reportMismatch(final PartLink link)
    {
        LOGGER.warn("Question {} carries over from {}, which does not take the same type of answer",
            link.part().getPath(), link.source().getPath());
        ErrorLogger.logProblem("A carriesOver link joins a question to a part it cannot take its answer from",
            ErrorContext.of(AnswerCarrier.class, "carryOver").about(link.part().getPath())
                .with("source", link.source().getPath()));
    }
}
