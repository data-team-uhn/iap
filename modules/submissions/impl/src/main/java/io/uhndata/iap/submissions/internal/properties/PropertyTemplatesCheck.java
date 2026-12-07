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

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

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
import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;
import io.uhndata.iap.validation.spi.ValidityCheck;

/**
 * Checks the property templates of a schema version before it is published: each one makes a property a submission
 * may derive, and parses and reads only what a submission offers it. A requirement's data is read by the names its
 * fulfiller offers, so a name that names two things, such as two questions of one form, is refused rather than read
 * from either.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class PropertyTemplatesCheck implements ValidityCheck
{
    private final TextTemplates templates;

    private final TemplateVariables variables;

    /**
     * Binds what parses the templates, and what reads each kind of requirement.
     *
     * @param templates parses the templates
     * @param fulfillers reads each kind of requirement, in ascending {@code service.ranking}
     */
    @Activate
    public PropertyTemplatesCheck(@Reference final TextTemplates templates,
        @Reference(cardinality = ReferenceCardinality.MULTIPLE, policyOption = ReferencePolicyOption.GREEDY)
        final List<FulfillerData> fulfillers)
    {
        this.templates = templates;
        this.variables = new TemplateVariables(fulfillers);
    }

    @Override
    public boolean appliesTo(final Resource target)
    {
        return target.isResourceType(SchemaVersion.RESOURCE_TYPE);
    }

    @Override
    public List<String> check(final Resource target)
    {
        final SchemaVersion version = Objects.requireNonNull(target.adaptTo(SchemaVersion.class),
            "A resource of the schema version type reads as a schema version");
        final Map<String, Map<String, List<String>>> offered = this.offeredBy(version);
        return new PropertyTemplates(target).asMap().entrySet().stream()
            .flatMap(template -> this.problemsOf(template.getKey(), template.getValue(), offered))
            .collect(Collectors.toList());
    }

    /** The names each requirement offers, by its fulfiller's variable, then by the requirement's name. */
    private Map<String, Map<String, List<String>>> offeredBy(final SchemaVersion version)
    {
        final Map<String, Map<String, List<String>>> offered = new HashMap<>();
        for (final Requirement requirement : version.getRequirements()) {
            this.variables.fulfillerOf(requirement).ifPresent(fulfiller -> offered
                .computeIfAbsent(fulfiller.getVariable(), variable -> new HashMap<>())
                .put(requirement.getName(), fulfiller.getNames(requirement)));
        }
        return offered;
    }

    private Stream<String> problemsOf(final String property, final String template,
        final Map<String, Map<String, List<String>>> offered)
    {
        final String about = "The template of the submission's " + property;
        if (!Submission.DERIVABLE_PROPERTIES.contains(property)) {
            return Stream.of("A submission cannot derive its " + property + "; it can derive "
                + String.join(", ", Submission.DERIVABLE_PROPERTIES.stream().sorted().toList()));
        }
        final TextTemplate parsed;
        try {
            parsed = this.templates.parse("the " + property + " template", template);
        } catch (final TemplateException e) {
            return Stream.of(about + " does not parse: " + e.getMessage());
        }
        return parsed.references().stream().sorted()
            .map(reference -> unknownReference(reference, offered))
            .filter(Objects::nonNull)
            .map(problem -> about + " reads " + problem);
    }

    /** What is wrong with one reference, or {@code null} when it reads something a submission offers. */
    private static String unknownReference(final String reference, final Map<String, Map<String, List<String>>> offered)
    {
        final String[] path = reference.split("\\.", -1);
        if (path.length < 2) {
            return null;
        }
        if (TemplateVariables.SUBMISSION_VARIABLE.equals(path[0])) {
            return TemplateVariables.SUBMISSION_VALUES.contains(path[1]) ? null
                : "the submission's " + path[1] + ", which it does not offer";
        }
        final Map<String, List<String>> requirements = offered.get(path[0]);
        // Any other name is the template's own, set or looped over in it, or one strict rendering refuses
        return requirements == null ? null : requirementProblem(reference, path, requirements);
    }

    /** What is wrong with reading one requirement's data, or {@code null} when its fulfiller offers it. */
    private static String requirementProblem(final String reference, final String[] path,
        final Map<String, List<String>> requirements)
    {
        final List<String> names = requirements.get(path[1]);
        if (names == null) {
            return reference + ", but " + path[1] + " is no requirement of this version read as " + path[0];
        }
        final int count = path.length < 3 ? 1 : Collections.frequency(names, path[2]);
        if (count == 0) {
            return reference + ", which " + path[1] + " does not offer";
        }
        return count > 1 ? reference + ", which names " + count + " things in " + path[1] : null;
    }
}
