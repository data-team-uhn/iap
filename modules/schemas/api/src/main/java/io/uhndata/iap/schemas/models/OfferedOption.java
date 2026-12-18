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
package io.uhndata.iap.schemas.models;

import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.conditions.models.Condition;

/**
 * One answer a {@link Question} offers: the stored value, the label a person reads, an optional description of when
 * it applies, and the condition under which a submission is offered it.
 *
 * <p>Declared {@link AnswerOption} children and the items at {@link Question#getOptionsFrom()} both become this,
 * so the code that reads a question's options works the same for both.</p>
 *
 * @param value what an answer picking this option stores, and what a condition compares against
 * @param label what a person reads
 * @param description when this option applies; empty when there is none
 * @param condition when a submission is offered this option, judged against the submission; {@code null} when every
 *     submission is
 * @version $Id$
 * @since 0.1.0
 */
public record OfferedOption(@NotNull String value, @NotNull String label, @NotNull String description,
    @Nullable Condition condition)
{
    /**
     * An option every submission is offered.
     *
     * @param value what an answer picking this option stores, and what a condition compares against
     * @param label what a person reads
     * @param description when this option applies; empty when there is none
     */
    public OfferedOption(@NotNull final String value, @NotNull final String label, @NotNull final String description)
    {
        this(value, label, description, null);
    }
}
