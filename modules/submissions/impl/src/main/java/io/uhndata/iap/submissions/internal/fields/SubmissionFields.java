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

import java.util.HashMap;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.spi.EntityRefresher;

/**
 * Fills in the fields a submission's schema version says it derives from its own content, such as its title, each
 * time the submission changes. A field whose template comes out empty is removed, so the screens name the submission
 * their own way.
 *
 * <p>A template that cannot be filled in, such as one reading an unanswered question without {@code $!}, leaves its
 * field as it was. The problem is recorded once for each template, rather than at every save.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = EntityRefresher.class)
public class SubmissionFields implements EntityRefresher
{
    private static final Logger LOGGER = LoggerFactory.getLogger(SubmissionFields.class);

    private final TextTemplates templates;

    /** Each template parsed once, by its version, field and text. */
    private final Map<String, TextTemplate> parsed = new ConcurrentHashMap<>();

    /** The templates whose failure was recorded already. */
    private final Set<String> reported = ConcurrentHashMap.newKeySet();

    /**
     * Binds what fills in the templates.
     *
     * @param templates parses and fills in the templates
     */
    @Activate
    public SubmissionFields(@Reference final TextTemplates templates)
    {
        this.templates = templates;
    }

    @Override
    public String getEntityType()
    {
        return Submission.RESOURCE_TYPE;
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
        final Map<String, Object> variables = new FieldVariables(submission).asMap();
        final Map<String, String> changes = new HashMap<>();
        version.getSubmissionFields().forEach((field, template) -> {
            if (Submission.DERIVABLE_PROPERTIES.contains(field)) {
                filledIn(version, field, template, variables)
                    .filter(value -> !value.equals(entity.getValueMap().get(field, "")))
                    .ifPresent(value -> changes.put(field, value));
            }
        });
        if (!changes.isEmpty()) {
            write(entity, changes);
        }
    }

    /**
     * Fills in one field's template.
     *
     * @return the field's new value, empty to remove it; nothing when the template cannot be filled in
     */
    private Optional<String> filledIn(final SchemaVersion version, final String field, final String template,
        final Map<String, Object> variables)
    {
        final String key = version.getPath() + "#" + field + "\n" + template;
        try {
            return Optional.of(this.parsed.computeIfAbsent(key,
                ignored -> this.templates.parse("submission field " + field + " of " + version.getPath(), template))
                .render(variables).strip());
        } catch (final TemplateException e) {
            if (this.reported.add(key)) {
                LOGGER.warn("The {} field of submissions against {} cannot be made: {}", field, version.getPath(),
                    e.getMessage());
                ErrorLogger.logProblem("a submission field's template cannot be filled in",
                    ErrorContext.of(SubmissionFields.class, "refresh").about(version.getPath())
                        .with("field", field).with("reason", e.getMessage()));
            }
            return Optional.empty();
        }
    }

    private static void write(final Resource entity, final Map<String, String> changes) throws PersistenceException
    {
        VersioningUtils.checkOut(entity);
        final ModifiableValueMap properties = Objects.requireNonNull(entity.adaptTo(ModifiableValueMap.class),
            "The engine writes through a session that can modify what it was given");
        changes.forEach((field, value) -> {
            if (value.isEmpty()) {
                properties.remove(field);
            } else {
                properties.put(field, value);
            }
        });
    }
}
