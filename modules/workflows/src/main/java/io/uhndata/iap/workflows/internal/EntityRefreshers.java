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
import java.util.List;
import java.util.Objects;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicy;

import io.uhndata.iap.workflows.spi.EntityRefresher;

/**
 * Hands each entity a delivery changed to the refreshers of its type, before the delivery commits.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = EntityRefreshers.class)
public class EntityRefreshers
{
    @Reference(cardinality = ReferenceCardinality.MULTIPLE, policy = ReferencePolicy.DYNAMIC)
    private volatile List<EntityRefresher> refreshers;

    /**
     * Refreshes entities, each with every refresher of its type.
     *
     * @param entities the entities a delivery changed
     * @throws PersistenceException if a refresher cannot write an entity
     */
    void refresh(final Collection<Resource> entities) throws PersistenceException
    {
        // Read once: the registry replaces the list, and a REPLACE field is null until the first refresher arrives
        final List<EntityRefresher> current = Objects.requireNonNullElse(this.refreshers, List.of());
        for (final Resource entity : entities) {
            for (final EntityRefresher refresher : current) {
                if (entity.isResourceType(refresher.getEntityType())) {
                    refresher.refresh(entity);
                }
            }
        }
    }
}
