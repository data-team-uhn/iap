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
package io.uhndata.iap.submissions.internal.fields;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;
import io.uhndata.iap.validation.spi.ValidityCheck;

/**
 * Checks the fields a schema version has its submissions derive, before it is published: each one is a field a
 * submission may derive, and its template parses and reads only what a submission offers it. An answer is named by
 * its question's name, so a name two questions share is refused rather than read from either.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class SubmissionFieldsCheck implements ValidityCheck
{
    private final TextTemplates templates;

    /**
     * Binds what parses the templates.
     *
     * @param templates parses the templates
     */
    @Activate
    public SubmissionFieldsCheck(@Reference final TextTemplates templates)
    {
        this.templates = templates;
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
        final Map<String, Long> questionNames = version.getQuestions().stream()
            .collect(Collectors.groupingBy(Question::getName, Collectors.counting()));
        return version.getSubmissionFields().entrySet().stream()
            .flatMap(field -> problemsOf(field.getKey(), field.getValue(), questionNames))
            .collect(Collectors.toList());
    }

    private Stream<String> problemsOf(final String field, final String template, final Map<String, Long> questions)
    {
        if (!Submission.DERIVABLE_PROPERTIES.contains(field)) {
            return Stream.of("A submission cannot derive its " + field + "; it can derive "
                + String.join(", ", Submission.DERIVABLE_PROPERTIES.stream().sorted().toList()));
        }
        final TextTemplate parsed;
        try {
            parsed = this.templates.parse("submission field " + field, template);
        } catch (final TemplateException e) {
            return Stream.of("The template of the submission's " + field + " does not parse: " + e.getMessage());
        }
        return parsed.references().stream().sorted()
            .map(reference -> reference.split("\\.", -1))
            .map(path -> unknownReference(path, questions))
            .filter(Objects::nonNull)
            .map(problem -> "The template of the submission's " + field + " " + problem);
    }

    /** What is wrong with one reference, or {@code null} when it reads something a submission offers. */
    private static String unknownReference(final String[] path, final Map<String, Long> questions)
    {
        if (path.length < 2) {
            return null;
        }
        return switch (path[0]) {
            case FieldVariables.ANSWERS_VARIABLE -> questionProblem(path[1], questions);
            case FieldVariables.SUBMISSION_VARIABLE -> FieldVariables.SUBMISSION_VALUES.contains(path[1]) ? null
                : "reads the submission's " + path[1] + ", which it does not offer";
            // Any other name is the template's own, set or looped over in it, or one strict rendering refuses
            default -> null;
        };
    }

    private static String questionProblem(final String name, final Map<String, Long> questions)
    {
        final long count = questions.getOrDefault(name, 0L);
        if (count == 0) {
            return "reads the answer to " + name + ", which is not a question of this version";
        }
        return count > 1 ? "reads the answer to " + name + ", which names " + count + " questions of this version"
            : null;
    }
}
