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
import java.util.Map;

import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;

/**
 * The answers to a form, as people read them, such as the label of the option an answer picks. Each answer is there
 * by its question's name, and by its question's path in the form, such as {@code why/reason} for a question in the
 * section {@code why}. A name never contains a slash, and a question at the top of the form has its name for its
 * path, which no other question's name displaces. Of two questions sharing a name, the first one answered is read by
 * that name, and each by its path. An unanswered question is absent.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = FulfillerData.class)
public class AnswersData implements FulfillerData
{
    /** The name the answers go under. */
    static final String FULFILLER_NAME = "answers";

    @Override
    public String getName()
    {
        return FULFILLER_NAME;
    }

    @Override
    public boolean handles(final Requirement requirement)
    {
        return requirement instanceof FormRequirement;
    }

    @Override
    public Map<String, String> getData(final Requirement requirement, final Submission submission)
    {
        final String inForm = requirement.getPath() + "/";
        final Map<String, String> byPath = new LinkedHashMap<>();
        final Map<String, String> byName = new LinkedHashMap<>();
        for (final Answer answer : submission.getAnswers()) {
            final Question question = answer.getQuestion();
            final String read = answer.getDisplayValue();
            if (question != null && read != null && question.getPath().startsWith(inForm)) {
                byPath.putIfAbsent(question.getPath().substring(inForm.length()), read);
                byName.putIfAbsent(question.getName(), read);
            }
        }
        byName.forEach(byPath::putIfAbsent);
        return byPath;
    }
}
