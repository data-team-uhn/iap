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

import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.entities.models.Entity;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Tests for {@link ChangedEntities}: which entities a delivery's changes add up to.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class ChangedEntitiesTest
{
    private static final String TYPE = "sling:resourceType";

    private final SlingContext context = new SlingContext(ResourceResolverType.RESOURCERESOLVER_MOCK);

    @Test
    void listsEachEntityOnceInTheOrderItWasFirstChanged()
    {
        this.context.create().resource("/Things/one", TYPE, Entity.RESOURCE_TYPE);
        this.context.create().resource("/Things/one/part", TYPE, "sub/Answer");
        this.context.create().resource("/Things/two", TYPE, Entity.RESOURCE_TYPE);

        final List<Resource> entities = new ChangedEntities(this.context.resourceResolver(),
            List.of("/Things/two", "/Things/one/part", "/Things/one", "/Things/two")).list();

        assertEquals(List.of("/Things/two", "/Things/one"), entities.stream().map(Resource::getPath).toList());
    }

    @Test
    void findsNoEntityForAChangeOutsideAny()
    {
        this.context.create().resource("/Elsewhere/thing", Map.of(TYPE, "sling:Folder"));

        assertEquals(List.of(),
            new ChangedEntities(this.context.resourceResolver(), List.of("/Elsewhere/thing", "/Nowhere")).list());
    }
}
