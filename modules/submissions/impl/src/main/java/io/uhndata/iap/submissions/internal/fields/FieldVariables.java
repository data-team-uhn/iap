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
package io.uhndata.iap.submissions.internal.fields;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;

/**
 * What a submission field's template can read about its submission.
 *
 * <ul>
 * <li>{@code $answers.<question name>}: an answer as people read it, such as the label of the option it picks. An
 * unanswered question is absent, so write {@code $!answers.kind} or {@code #if($answers.kind)} for one that may
 * be.</li>
 * <li>{@code $submission.serialNumber}: the submission's own values the platform offers.</li>
 * <li>{@code $date}: formats a date, as {@code $date.format($answers.startDate, 'd MMMM yyyy')}.</li>
 * </ul>
 *
 * @version $Id$
 * @since 0.1.0
 */
final class FieldVariables
{
    /** The variable holding the answers, by question name. */
    static final String ANSWERS_VARIABLE = "answers";

    /** The variable holding the submission's own values. */
    static final String SUBMISSION_VARIABLE = "submission";

    /** The variable formatting dates. */
    static final String DATE_VARIABLE = "date";

    /** The submission's own values a template may read. */
    static final Set<String> SUBMISSION_VALUES = Set.of("serialNumber");

    private static final DateTool DATE_TOOL = new DateTool();

    private final Submission submission;

    /**
     * Reads a submission for its templates.
     *
     * @param submission the submission whose fields are made
     */
    FieldVariables(final Submission submission)
    {
        this.submission = submission;
    }

    /**
     * The variables, by name.
     *
     * @return the variables a template can read
     */
    Map<String, Object> asMap()
    {
        // A HashMap, since a value the submission lacks is there as null, which a template reads as nothing
        final Map<String, Object> own = new HashMap<>();
        own.put("serialNumber", this.submission.getSerialNumber());
        return Map.of(ANSWERS_VARIABLE, answers(), SUBMISSION_VARIABLE, own, DATE_VARIABLE, DATE_TOOL);
    }

    private Map<String, String> answers()
    {
        final Map<String, String> byName = new LinkedHashMap<>();
        for (final Answer answer : this.submission.getAnswers()) {
            final Question question = answer.getQuestion();
            final String read = answer.getDisplayValue();
            if (question != null && read != null) {
                byName.putIfAbsent(question.getName(), read);
            }
        }
        return byName;
    }
}
