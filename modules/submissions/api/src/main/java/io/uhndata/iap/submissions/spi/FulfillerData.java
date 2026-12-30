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
package io.uhndata.iap.submissions.spi;

import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Submission;

/**
 * What a submission holds for one kind of requirement, as people read it: the answers to a form, the documents
 * uploaded for a document requirement. Any bundle may register one, so a kind of requirement can live in a module of
 * its own and still be read.
 *
 * <p>A fulfiller's data goes under its name, such as {@code answers}, and each requirement it handles adds that
 * requirement's data under the requirement's own name. A template then reads {@code $answers.<form>.<question>}.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface FulfillerData
{
    /**
     * The name this fulfiller's data goes under, the same for every requirement it handles. Templates read it as a
     * variable, so it is a single word: letters and digits, starting with a lowercase letter, in camel case. It is
     * unique among the fulfillers, and neither {@code submission} nor {@code date}, which templates read for the
     * submission's own values and for formatting dates.
     *
     * @return a name, such as {@code answers} or {@code dataSelection}
     */
    @NotNull
    String getName();

    /**
     * Whether this fulfiller holds data for a requirement. Keep it to a type test.
     *
     * @param requirement a requirement of a schema version
     * @return {@code true} to be asked for its data
     */
    boolean handles(@NotNull Requirement requirement);

    /**
     * What a submission holds for a requirement.
     *
     * @param requirement a requirement {@link #handles} has claimed
     * @param submission the submission to read
     * @return the data, a map by name, or a list of such maps where the requirement is fulfilled several times;
     *     empty if the submission holds nothing for it yet
     */
    @NotNull
    Object getData(@NotNull Requirement requirement, @NotNull Submission submission);
}
