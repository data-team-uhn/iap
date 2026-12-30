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
import java.util.Objects;
import java.util.Optional;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicyOption;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;
import io.uhndata.iap.templates.spi.TemplateVariablesProvider;

/**
 * What a template can read about a submission.
 *
 * <ul>
 * <li>{@code $<fulfiller>.<requirement>}: what the submission holds for each requirement that applies, under the
 * name of the fulfiller that reads it, such as {@code $answers.request.startDate} for an answer as people read it.
 * Something the submission does not hold yet is absent, so write {@code $!answers.request.kind} or
 * {@code #if($answers.request.kind)} for it.</li>
 * <li>{@code $submission.serialNumber}: the submission's own values the platform offers.</li>
 * </ul>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = TemplateVariablesProvider.class)
public class SubmissionVariables implements TemplateVariablesProvider
{
    /** The variable holding the submission's own values. */
    private static final String SUBMISSION_VARIABLE = "submission";

    /** The submission's own value a workflow step numbered it with. */
    private static final String SERIAL_NUMBER_VALUE = "serialNumber";

    private final List<FulfillerData> fulfillers;

    /**
     * Binds what reads each kind of requirement. A fulfiller registered later restarts this component, so it is read
     * from then on.
     *
     * @param fulfillers reads each kind of requirement, the first that handles a requirement reading it
     */
    @Activate
    public SubmissionVariables(
        @Reference(cardinality = ReferenceCardinality.MULTIPLE, policyOption = ReferencePolicyOption.GREEDY)
        final List<FulfillerData> fulfillers)
    {
        this.fulfillers = List.copyOf(fulfillers);
    }

    @Override
    public Map<String, Object> getVariables(final Resource subject)
    {
        if (!subject.isResourceType(Submission.RESOURCE_TYPE)) {
            return Map.of();
        }
        final Submission submission = Objects.requireNonNull(subject.adaptTo(Submission.class),
            "A resource of the submission type reads as a submission");
        final Map<String, Object> variables = new HashMap<>(this.readFulfillers(submission));
        variables.put(SUBMISSION_VARIABLE, readOwnValues(submission));
        return variables;
    }

    /**
     * What a submission holds for its requirements, by the name of the fulfiller reading them, then by the name of the
     * requirement. Every fulfiller is there, empty where no requirement of its kind applies, or where this session
     * cannot read the schema version.
     */
    private Map<String, Map<String, Object>> readFulfillers(final Submission submission)
    {
        final Map<String, Map<String, Object>> held = new HashMap<>();
        this.fulfillers.forEach(fulfiller -> held.putIfAbsent(fulfiller.getName(), new LinkedHashMap<>()));
        final SchemaVersion version = submission.findSchemaVersion();
        if (version != null) {
            version.getRequirements().stream()
                .filter(submission::isApplicable)
                .forEach(requirement -> this.findFulfillerOf(requirement).ifPresent(fulfiller -> held
                    .get(fulfiller.getName()).put(requirement.getName(), fulfiller.getData(requirement, submission))));
        }
        return held;
    }

    private Optional<FulfillerData> findFulfillerOf(final Requirement requirement)
    {
        return this.fulfillers.stream().filter(fulfiller -> fulfiller.handles(requirement)).findFirst();
    }

    /** The submission's own values. One it lacks is there as {@code null}, which a template reads as nothing. */
    private static Map<String, Object> readOwnValues(final Submission submission)
    {
        final Map<String, Object> own = new HashMap<>();
        own.put(SERIAL_NUMBER_VALUE, submission.getSerialNumber());
        return own;
    }
}
