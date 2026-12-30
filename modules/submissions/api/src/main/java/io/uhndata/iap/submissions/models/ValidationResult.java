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

import java.util.List;
import java.util.Objects;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.schemas.models.Validation;

/**
 * A Sling Model wrapping a {@code sub:ValidationResult} node: what a model decided for one {@link Validation} of
 * the schema, such as whether an upload is a research proposal. Nobody fills it in, so it holds only the
 * model's runs; {@link #getOutcome()} reads the current one.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = ValidationResult.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class ValidationResult extends ExtractablePart
{
    /** The {@code sling:resourceType} of a {@code sub:ValidationResult} node. */
    public static final String RESOURCE_TYPE = "sub/ValidationResult";

    /**
     * What a model decided for a validation.
     *
     * @since 0.1.0
     */
    public enum Outcome
    {
        /** The model is sure the upload passes. */
        YES("yes"),
        /** The model is sure the upload does not pass. */
        NO("no"),
        /** The model gave no usable yes or no, or was less sure than its threshold. */
        UNSURE("unsure"),
        /** There is no current run to decide from. */
        UNDECIDED("undecided");

        private final String value;

        Outcome(final String value)
        {
            this.value = value;
        }

        /**
         * The word a run stores for this outcome, and a condition compares with.
         *
         * @return the outcome's value, such as {@code yes}
         */
        @NotNull
        public String getValue()
        {
            return this.value;
        }
    }

    @ValueMapValue
    private String validation;

    /**
     * The validation of the schema this records the outcome of.
     *
     * @return the validation
     * @throws NullPointerException if this session cannot read the validation
     */
    @NotNull
    public Validation getValidation()
    {
        return Objects.requireNonNull(this.findValidation(), "A validation result names its validation");
    }

    /**
     * The validation of the schema this records the outcome of, for a session that may not be able to read it.
     *
     * @return the validation, or {@code null} if this session cannot read it
     */
    @Nullable
    public Validation findValidation()
    {
        return this.getReference(this.validation, Validation.class);
    }

    /**
     * Returns what the current run decided. A yes or no counts only when the model is as sure as the threshold the
     * run was held to, or the validation's threshold when the run recorded none; anything else is
     * {@link Outcome#UNSURE}.
     *
     * @return the outcome; {@link Outcome#UNDECIDED} when there is no current run
     */
    @NotNull
    public Outcome getOutcome()
    {
        final Extraction current = this.getCurrentExtraction();
        if (current == null) {
            return Outcome.UNDECIDED;
        }
        final List<String> values = current.getExtractedValues();
        final Double confidence = current.getConfidence();
        if (values.size() != 1 || confidence == null || confidence < this.getThresholdFor(current)) {
            return Outcome.UNSURE;
        }
        final String value = values.get(0);
        if (Outcome.YES.getValue().equals(value)) {
            return Outcome.YES;
        }
        return Outcome.NO.getValue().equals(value) ? Outcome.NO : Outcome.UNSURE;
    }

    /**
     * Whether this records the outcome of the given validation.
     *
     * @param other the validation to compare with
     * @return {@code true} if this result's validation is the same node; {@code false} also if this session cannot
     *     read it
     */
    public boolean isAbout(@NotNull final Validation other)
    {
        final Validation decided = this.findValidation();
        return decided != null && other.getPath().equals(decided.getPath());
    }

    private double getThresholdFor(final Extraction run)
    {
        final Double recorded = run.getConfidenceThreshold();
        if (recorded != null) {
            return recorded;
        }
        final Validation decided = this.findValidation();
        return decided == null ? Validation.DEFAULT_CONFIDENCE_THRESHOLD : decided.getConfidenceThreshold();
    }
}
