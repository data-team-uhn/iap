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
package io.uhndata.iap.schemas.editing.internal.checks;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.AnswerOption;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.validation.spi.ValidityCheck;

/**
 * Checks that no answer option's value is blank, which its node type cannot prevent, and that no two options of a
 * question share a value. Also checks that no question both lists its options and takes them from elsewhere.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class AnswerOptionsCheck extends SchemaVersionCheck
{
    @Override
    public List<String> check(final Resource version)
    {
        return DraftParts.ofType(version, DraftParts.QUESTION_TYPE)
            .flatMap(part -> problems(DraftParts.asQuestion(part), DraftParts.describe(part, version)).stream())
            .toList();
    }

    private static List<String> problems(final Question question, final String where)
    {
        final List<String> problems = new ArrayList<>();
        final List<AnswerOption> options = question.getOptions();
        if (question.getOptionsFrom() != null && !options.isEmpty()) {
            problems.add(where + " both lists its options and takes them from " + question.getOptionsFrom());
        }
        final Set<String> values = new HashSet<>();
        for (final AnswerOption option : options) {
            final String value = option.getValue();
            if (value.isBlank()) {
                problems.add(where + " has an option without a value");
            } else if (!values.add(value)) {
                problems.add(where + " offers the value \"" + value + "\" more than once");
            }
        }
        return problems;
    }
}
