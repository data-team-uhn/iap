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
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicyOption;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;
import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.spi.EntityRefresher;

/**
 * Fills in the properties a submission's schema version says it derives from its own content, such as its title,
 * each time the submission changes. A property whose template comes out empty is removed, so the screens name the
 * submission their own way.
 *
 * <p>A template that cannot be filled in, such as one reading an unanswered question without {@code $!}, leaves its
 * property as it was. The problem is recorded once for each template, rather than at every save.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = EntityRefresher.class)
public class DerivedProperties implements EntityRefresher
{
    private static final Logger LOGGER = LoggerFactory.getLogger(DerivedProperties.class);

    private final TextTemplates templateEngine;

    private final TemplateVariables variables;

    /** Each template parsed once, by its version, property and text. */
    private final Map<String, TextTemplate> parsed = new ConcurrentHashMap<>();

    /** The templates whose failure was recorded already. */
    private final Set<String> reported = ConcurrentHashMap.newKeySet();

    /**
     * Binds what fills in the templates, and what reads each kind of requirement for them. A fulfiller registered
     * later restarts this component, so it is read from then on.
     *
     * @param templateEngine parses and fills in the templates
     * @param fulfillers reads each kind of requirement, in ascending {@code service.ranking}
     */
    @Activate
    public DerivedProperties(@Reference final TextTemplates templateEngine,
        @Reference(cardinality = ReferenceCardinality.MULTIPLE, policyOption = ReferencePolicyOption.GREEDY)
        final List<FulfillerData> fulfillers)
    {
        this.templateEngine = templateEngine;
        this.variables = new TemplateVariables(fulfillers);
    }

    @Override
    public boolean handles(final Resource entity)
    {
        return entity.isResourceType(Submission.RESOURCE_TYPE);
    }

    @Override
    public void refresh(final Resource entity) throws PersistenceException
    {
        final Submission submission = Objects.requireNonNull(entity.adaptTo(Submission.class),
            "A resource of the submission type reads as a submission");
        final SchemaVersion version = submission.findSchemaVersion();
        if (version == null) {
            return;
        }
        final Resource versionResource = Objects.requireNonNull(
            entity.getResourceResolver().getResource(version.getPath()), "The schema version just read is there");
        final Map<String, Object> read = this.variables.of(submission, version);
        final Map<String, String> changes = new HashMap<>();
        new PropertyTemplates(versionResource).asMap().forEach((property, template) -> {
            if (Submission.DERIVABLE_PROPERTIES.contains(property)) {
                filledIn(version, property, template, read)
                    .filter(value -> !value.equals(entity.getValueMap().get(property, "")))
                    .ifPresent(value -> changes.put(property, value));
            }
        });
        if (!changes.isEmpty()) {
            write(entity, changes);
        }
    }

    /**
     * Fills in one property's template.
     *
     * @return the property's new value, empty to remove it; nothing when the template cannot be filled in
     */
    private Optional<String> filledIn(final SchemaVersion version, final String property, final String template,
        final Map<String, Object> variables)
    {
        final String key = version.getPath() + "#" + property + "\n" + template;
        try {
            return Optional.of(this.parsed.computeIfAbsent(key,
                ignored -> this.templateEngine.parse("the " + property + " template of " + version.getPath(), template))
                .render(variables).strip());
        } catch (final TemplateException e) {
            if (this.reported.add(key)) {
                LOGGER.warn("The {} of submissions against {} cannot be made: {}", property, version.getPath(),
                    e.getMessage());
                ErrorLogger.logProblem("a submission property's template cannot be filled in",
                    ErrorContext.of(DerivedProperties.class, "refresh").about(version.getPath())
                        .with("property", property).with("reason", e.getMessage()));
            }
            return Optional.empty();
        }
    }

    private static void write(final Resource entity, final Map<String, String> changes) throws PersistenceException
    {
        VersioningUtils.checkOut(entity);
        final ModifiableValueMap properties = Objects.requireNonNull(entity.adaptTo(ModifiableValueMap.class),
            "The engine writes through a session that can modify what it was given");
        changes.forEach((property, value) -> {
            if (value.isEmpty()) {
                properties.remove(property);
            } else {
                properties.put(property, value);
            }
        });
    }
}
