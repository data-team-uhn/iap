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
package io.uhndata.iap.datarequirement.models;

import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Checks that a catalogue lists its versions in the order they were created. Oak-backed, since the node type
 * decides it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CatalogueVersionOrderTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    @Test
    void listsVersionsInTheOrderTheyWereCreated() throws PersistenceException
    {
        final ResourceResolver resolver = this.context.resourceResolver();
        final Resource catalogue = resolver.create(resolver.getResource("/"), "registry",
            Map.of("jcr:primaryType", "datareq:Catalogue", "title", "Registry"));
        final List<String> names = List.of("second", "first", "third");
        for (final String name : names) {
            resolver.create(catalogue, name, Map.of("jcr:primaryType", "datareq:CatalogueVersion", "version", name));
        }
        resolver.commit();

        assertEquals(names, resolver.getResource("/registry").adaptTo(Catalogue.class).getVersions().stream()
            .map(CatalogueVersion::getName).toList());
    }
}
