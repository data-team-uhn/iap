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
package io.uhndata.iap.links.testing;

import java.util.List;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Link;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.utils.testing.TestResolverFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link LinkServices}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class LinkServicesTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private LinkServices links;

    @BeforeEach
    void setUp()
    {
        this.links = LinkServices.installIn(this.context);
    }

    @Test
    void linksContentThroughTheTypesItDefines() throws PersistenceException, RepositoryException
    {
        this.links.defineInternal("related");
        final Resource source = this.referenceable("/Things/a");
        final Resource destination = this.referenceable("/Things/b");

        source.adaptTo(Linkable.class).addLink(destination.adaptTo(Content.class), "related", "see also");
        this.context.resourceResolver().commit();

        final List<Link> held = source.adaptTo(Linkable.class).getLinks("related");
        assertEquals(List.of("see also"), held.stream().map(Link::getLabel).collect(Collectors.toList()));
        assertEquals("/Things/b", ((InternalLink) held.get(0)).getDestination().getPath());
    }

    @Test
    void knowsATypeDefinedAfterTheFirstLookup() throws PersistenceException, RepositoryException
    {
        this.links.defineInternal("related");
        final Resource source = this.referenceable("/Things/a");
        final Resource destination = this.referenceable("/Things/b");
        source.adaptTo(Linkable.class).getLinks("related");

        this.links.defineInternal("follows");
        source.adaptTo(Linkable.class).addLink(destination.adaptTo(Content.class), "follows", null);
        this.context.resourceResolver().commit();

        assertEquals(1, source.adaptTo(Linkable.class).getLinks("follows").size());
    }

    @Test
    void servesTheServiceLoginsThroughTheTestsOwnResolver()
    {
        assertTrue(this.context.getService(ResourceResolverFactory.class) instanceof TestResolverFactory);
    }

    private Resource referenceable(final String path) throws PersistenceException, RepositoryException
    {
        final Resource resource = this.context.create().resource(path, "sling:resourceType", Content.RESOURCE_TYPE);
        resource.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
        return resource;
    }
}
