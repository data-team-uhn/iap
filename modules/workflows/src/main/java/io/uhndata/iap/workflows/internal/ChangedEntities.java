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
package io.uhndata.iap.workflows.internal;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceUtil;

import io.uhndata.iap.entities.models.Entity;

/**
 * The entities a delivery changed: the nearest entity at or above each changed resource, each once. A resource part of
 * no entity changes none. A removed node changed the entity that held it.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class ChangedEntities
{
    private final List<Resource> entities;

    /**
     * Finds the entities, as the session sees them now.
     *
     * @param resolver the session holding the delivery's changes
     * @param changed the absolute paths of the resources the delivery changed, entities or parts of one; a path this
     *            session has removed stands for the nearest node above it that remains
     */
    ChangedEntities(final ResourceResolver resolver, final Collection<String> changed)
    {
        this.entities = changed.stream()
            .map(path -> nearestRemaining(resolver, path))
            .flatMap(Optional::stream)
            .map(ChangedEntities::enclosingEntity)
            .flatMap(Optional::stream)
            .collect(Collectors.toMap(Resource::getPath, entity -> entity, (first, second) -> first,
                LinkedHashMap::new))
            .values().stream()
            .collect(Collectors.toList());
    }

    /**
     * The entities, in the order the delivery first changed them.
     *
     * @return the entities, each once
     */
    List<Resource> list()
    {
        return this.entities;
    }

    /**
     * Finds the resource at a path, or the nearest one above it when the session has removed it.
     *
     * @param resolver the session
     * @param path the absolute path
     * @return the resource; empty if nothing on the path remains
     */
    private static Optional<Resource> nearestRemaining(final ResourceResolver resolver, final String path)
    {
        return Stream.iterate(path, Objects::nonNull, ResourceUtil::getParent)
            .map(resolver::getResource)
            .filter(Objects::nonNull)
            .findFirst();
    }

    /**
     * Finds the nearest entity at or above a resource.
     *
     * @param resource the resource
     * @return the entity; empty when there is none
     */
    private static Optional<Resource> enclosingEntity(final Resource resource)
    {
        return Stream.iterate(resource, Objects::nonNull, Resource::getParent)
            .filter(candidate -> candidate.isResourceType(Entity.RESOURCE_TYPE))
            .findFirst();
    }
}
