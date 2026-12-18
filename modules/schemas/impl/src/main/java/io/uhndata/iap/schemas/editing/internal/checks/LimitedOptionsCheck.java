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
package io.uhndata.iap.schemas.editing.internal.checks;

import java.util.List;
import java.util.Optional;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.validation.spi.ValidityCheck;

/**
 * Checks that a question limited to another one's answer names a question of the same version, and not itself.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class LimitedOptionsCheck extends SchemaVersionCheck
{
    @Override
    public List<String> check(final Resource version)
    {
        return DraftParts.ofType(version, DraftParts.QUESTION_TYPE)
            .flatMap(part -> problem(part, version).stream())
            .toList();
    }

    private static Optional<String> problem(final Resource part, final Resource version)
    {
        final String limitedTo = DraftParts.asQuestion(part).getLimitedTo();
        if (limitedTo == null) {
            return Optional.empty();
        }
        final String where = DraftParts.describe(part, version);
        final Resource limiting = version.getChild(limitedTo);
        if (limiting == null || !limiting.isResourceType(Question.RESOURCE_TYPE)) {
            return Optional.of(where + " is limited to " + limitedTo + ", which is no question of this version");
        }
        if (limiting.getPath().equals(part.getPath())) {
            return Optional.of(where + " is limited to its own answer");
        }
        return Optional.empty();
    }
}
