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

import java.util.Arrays;

import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * When a submission gets its dossier, as its {@link DossierType} says.
 *
 * @version $Id$
 * @since 0.1.0
 */
public enum DossierCreation
{
    /** As soon as the submission is created. */
    ALWAYS("always", "with the first submission", true),

    /** Once a follow-up of the submission is started. */
    WHEN_NEEDED("whenNeeded", "when a follow-up is started", false);

    private final String name;

    private final String moment;

    private final boolean withTheSubmission;

    DossierCreation(final String name, final String moment, final boolean withTheSubmission)
    {
        this.name = name;
        this.moment = moment;
        this.withTheSubmission = withTheSubmission;
    }

    /**
     * Whether a dossier under this policy is opened as soon as its first submission is created.
     *
     * @return {@code true} for {@link #ALWAYS}
     */
    public boolean opensWithTheSubmission()
    {
        return this.withTheSubmission;
    }

    /**
     * When a dossier is created under this policy, as a reader of the documentation reads it.
     *
     * @return a phrase such as "when a follow-up is started"
     */
    @NotNull
    public String getMoment()
    {
        return this.moment;
    }

    /**
     * The policy stored under this name.
     *
     * @param name the stored value, such as {@code whenNeeded}; may be {@code null}
     * @return the policy of that name; {@link #ALWAYS} for any other name, or none
     */
    @NotNull
    public static DossierCreation named(@Nullable final String name)
    {
        return Arrays.stream(values())
            .filter(policy -> policy.name.equals(name))
            .findFirst()
            .orElse(ALWAYS);
    }
}
