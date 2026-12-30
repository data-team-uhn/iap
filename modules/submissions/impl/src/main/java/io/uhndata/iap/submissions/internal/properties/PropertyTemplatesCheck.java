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

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplates;
import io.uhndata.iap.validation.spi.ValidityCheck;

/**
 * Checks the property templates of a schema version before it is published: each one makes a property a submission
 * may derive, and parses. What a template reads is checked only when it is filled in, against a submission.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class PropertyTemplatesCheck implements ValidityCheck
{
    private final TextTemplates templates;

    /**
     * Binds what parses the templates.
     *
     * @param templates parses the templates
     */
    @Activate
    public PropertyTemplatesCheck(@Reference final TextTemplates templates)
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
        return new PropertyTemplates(target).asMap().entrySet().stream()
            .flatMap(template -> this.problemsOf(template.getKey(), template.getValue()))
            .collect(Collectors.toList());
    }

    private Stream<String> problemsOf(final String property, final String template)
    {
        if (!Submission.DERIVABLE_PROPERTIES.contains(property)) {
            return Stream.of("A submission cannot derive its " + property + "; it can derive "
                + String.join(", ", Submission.DERIVABLE_PROPERTIES.stream().sorted().toList()));
        }
        try {
            this.templates.parse("the " + property + " template", template);
            return Stream.empty();
        } catch (final TemplateException e) {
            return Stream.of("The template of the submission's " + property + " does not parse: " + e.getMessage());
        }
    }
}
