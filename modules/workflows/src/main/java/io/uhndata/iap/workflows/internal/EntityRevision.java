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
import java.util.UUID;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;

import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.workflows.api.WorkflowFailedException;

/**
 * Rewrites the revision token of each entity a delivery changed. When two commits set the same property, Oak
 * merges them if the values agree and refuses the second if they differ. A value that always differs makes the
 * second of two racing commits fail.
 *
 * <p>A counter will not do: computing the next value means reading the current one, and two writers that read
 * 1 both write 2, which merges.</p>
 *
 * <p>A delivery may change a part of an entity, such as a task. The token then goes on the entity enclosing it. A
 * removed node changed the entity that held it.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
final class EntityRevision
{
    private EntityRevision()
    {
    }

    /**
     * Rewrites the token on the nearest entity at or above each changed resource. A resource part of no entity changes
     * no token.
     *
     * @param resolver the engine's session, holding the delivery's changes
     * @param changed the absolute paths of the resources the delivery changed, entities or parts of one; a path this
     *            session has removed stands for the nearest node above it that remains
     * @throws WorkflowFailedException when the engine's session cannot write to an entity
     */
    static void stamp(final ResourceResolver resolver, final Collection<String> changed)
        throws WorkflowFailedException
    {
        for (final Resource entity : new ChangedEntities(resolver, changed).list()) {
            rewrite(entity);
        }
    }

    /**
     * Puts a new token on an entity.
     *
     * @param entity the entity
     * @throws WorkflowFailedException when the engine's session cannot write to it
     */
    private static void rewrite(final Resource entity) throws WorkflowFailedException
    {
        final ModifiableValueMap properties = entity.adaptTo(ModifiableValueMap.class);
        if (properties == null) {
            throw new WorkflowFailedException("The workflow engine cannot write to " + entity.getPath()
                + "; its service user is missing rights");
        }
        properties.put(Entity.REVISION_PROPERTY, UUID.randomUUID().toString());
    }
}
