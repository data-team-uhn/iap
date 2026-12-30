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
package io.uhndata.iap.submissions.models;

import java.util.Arrays;
import java.util.List;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.utils.Referenceable;

/**
 * A Sling Model wrapping a {@code sub:Answer} node: the answer to one question of the schema. The question says what
 * type the value has and what it means.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = Answer.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class Answer extends ExtractablePart implements Referenceable
{
    /** The {@code sling:resourceType} of a {@code sub:Answer} node. */
    public static final String RESOURCE_TYPE = "sub/Answer";

    @ValueMapValue
    private String question;

    @ValueMapValue
    private String[] value;

    /**
     * The question this answers.
     *
     * @return the question; {@code null} if none is set, or this session cannot resolve it
     */
    @Nullable
    public Question getQuestion()
    {
        return this.getReference(this.question, Question.class);
    }

    /**
     * The value or values the submitter typed or accepted, or that a follow-up started with from the submission it
     * follows. An extracted answer is not one of them until the submitter accepts or edits it.
     *
     * @return a copy of the stored values; {@code null} if the answer holds no value
     */
    @Nullable
    public String[] getValue()
    {
        return this.value == null ? null : this.value.clone();
    }

    @Override
    @NotNull
    public String getIdentifier()
    {
        return this.identifier;
    }

    /**
     * The submitter's own values, leaving out the blank ones: a blank value is a field clicked past, not an answer.
     *
     * @return the non-blank values; empty if the submitter gave none
     */
    @NotNull
    public List<String> getGivenValues()
    {
        return this.value == null ? List.of() : Arrays.stream(this.value).filter(each -> !each.isBlank()).toList();
    }
}
