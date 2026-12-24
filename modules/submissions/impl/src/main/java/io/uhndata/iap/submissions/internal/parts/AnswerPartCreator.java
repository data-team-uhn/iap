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

import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.internal.ApplicableItems;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartCreator;
import io.uhndata.iap.utils.VersioningUtils;

/**
 * Gives every question the submitter is shown an answer, empty until they fill it in.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = PartCreator.class)
public class AnswerPartCreator implements PartCreator
{
    private final ConditionEvaluator conditions;

    private final AnswerWriter writer;

    /**
     * Builds the creator.
     *
     * @param conditions decides which questions the submitter is shown
     * @param writer creates the answers
     */
    @Activate
    public AnswerPartCreator(@Reference final ConditionEvaluator conditions, @Reference final AnswerWriter writer)
    {
        this.conditions = conditions;
        this.writer = writer;
    }

    @Override
    public void createMissing(final Resource submission) throws PersistenceException
    {
        final Submission model = Objects.requireNonNull(submission.adaptTo(Submission.class),
            "Only a submission has parts");
        final Set<String> answered = model.getAnswers().stream()
            .map(Answer::getQuestion)
            .filter(Objects::nonNull)
            .map(Question::getPath)
            .collect(Collectors.toSet());
        for (final Question question : ApplicableItems.getQuestions(model, this.conditions)) {
            if (!answered.contains(question.getPath())) {
                VersioningUtils.checkOut(submission);
                this.writer.createEmpty(submission, question);
            }
        }
    }
}
