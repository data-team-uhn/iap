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
package io.uhndata.iap.submissions.internal.properties;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;

/**
 * What a property template can read about its submission.
 *
 * <ul>
 * <li>{@code $<variable>.<requirement>}: what the submission holds for each requirement that applies, under the
 * variable of the fulfiller that reads it, such as {@code $answers.request.startDate} for an answer as people read it.
 * Something the submission does not hold yet is absent, so write {@code $!answers.request.kind} or
 * {@code #if($answers.request.kind)} for it.</li>
 * <li>{@code $submission.serialNumber}: the submission's own values the platform offers.</li>
 * <li>{@code $date}: formats a date, as {@code $date.format($answers.request.startDate, 'd MMMM yyyy')}.</li>
 * </ul>
 *
 * @version $Id$
 * @since 0.1.0
 */
final class TemplateVariables
{
    /** The variable holding the submission's own values. */
    static final String SUBMISSION_VARIABLE = "submission";

    /** The variable formatting dates. */
    static final String DATE_VARIABLE = "date";

    /** The submission's own value a workflow step numbered it with. */
    static final String SERIAL_NUMBER_VALUE = "serialNumber";

    /** The submission's own values a template may read. */
    static final Set<String> SUBMISSION_VALUES = Set.of(SERIAL_NUMBER_VALUE);

    private static final DateTool DATE_TOOL = new DateTool();

    private final List<FulfillerData> fulfillers;

    /**
     * Uses the fulfillers registered.
     *
     * @param fulfillers what reads each kind of requirement, the first that handles a requirement reading it
     */
    TemplateVariables(final List<FulfillerData> fulfillers)
    {
        this.fulfillers = fulfillers;
    }

    /**
     * The fulfiller reading a requirement.
     *
     * @param requirement a requirement of a schema version
     * @return the first fulfiller that handles it; empty if none does
     */
    Optional<FulfillerData> fulfillerOf(final Requirement requirement)
    {
        return this.fulfillers.stream().filter(fulfiller -> fulfiller.handles(requirement)).findFirst();
    }

    /**
     * The variables a template can read about a submission, by name. Every fulfiller's variable is there, empty
     * where no requirement of its kind applies.
     *
     * @param submission the submission whose properties are made
     * @param version the schema version it answers
     * @return the variables
     */
    Map<String, Object> of(final Submission submission, final SchemaVersion version)
    {
        final Map<String, Map<String, Object>> held = new HashMap<>();
        this.fulfillers.forEach(fulfiller -> held.putIfAbsent(fulfiller.getVariable(), new LinkedHashMap<>()));
        for (final Requirement requirement : version.getRequirements()) {
            if (submission.isApplicable(requirement)) {
                this.fulfillerOf(requirement).ifPresent(fulfiller -> held.get(fulfiller.getVariable())
                    .put(requirement.getName(), fulfiller.getData(requirement, submission)));
            }
        }
        final Map<String, Object> variables = new HashMap<>(held);
        // A HashMap, since a value the submission lacks is there as null, which a template reads as nothing
        final Map<String, Object> own = new HashMap<>();
        own.put(SERIAL_NUMBER_VALUE, submission.getSerialNumber());
        variables.put(SUBMISSION_VARIABLE, own);
        variables.put(DATE_VARIABLE, DATE_TOOL);
        return variables;
    }
}
