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
package io.uhndata.iap.submissions.internal.fulfillers;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;

/**
 * The answers to a form, by question name, as people read them, such as the label of the option an answer picks. An
 * unanswered question is absent. Questions in sections are read by their own names too, so two questions sharing a
 * name are both listed among the names, and the first one answered is read.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = FulfillerData.class)
public class AnswersData implements FulfillerData
{
    /** The variable the answers go under. */
    static final String ANSWERS_VARIABLE = "answers";

    @Override
    public String getVariable()
    {
        return ANSWERS_VARIABLE;
    }

    @Override
    public boolean handles(final Requirement requirement)
    {
        return requirement instanceof FormRequirement;
    }

    @Override
    public List<String> getNames(final Requirement requirement)
    {
        return questionsOf((FormRequirement) requirement).map(Question::getName).collect(Collectors.toList());
    }

    @Override
    public Map<String, String> getData(final Requirement requirement, final Submission submission)
    {
        final String inForm = requirement.getPath() + "/";
        final Map<String, String> byName = new LinkedHashMap<>();
        for (final Answer answer : submission.getAnswers()) {
            final Question question = answer.getQuestion();
            final String read = answer.getDisplayValue();
            if (question != null && read != null && question.getPath().startsWith(inForm)) {
                byName.putIfAbsent(question.getName(), read);
            }
        }
        return byName;
    }

    private static Stream<Question> questionsOf(final FormRequirement form)
    {
        return Stream.concat(form.getQuestions().stream(), questionsIn(form.getSections()));
    }

    private static Stream<Question> questionsIn(final List<Section> sections)
    {
        return sections.stream()
            .flatMap(section -> Stream.concat(section.getQuestions().stream(), questionsIn(section.getSections())));
    }
}
