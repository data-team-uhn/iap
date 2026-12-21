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

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.jetbrains.annotations.NotNull;
import org.osgi.framework.Constants;

import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.internal.LinkManagerImpl;
import io.uhndata.iap.links.models.InternalLinkDefinition;
import io.uhndata.iap.links.models.LinkDefinition;
import io.uhndata.iap.utils.testing.TestResolverFactory;

/**
 * Gives a JCR-backed mock repository the links service, so that content read as {@code Linkable} lists, adds and
 * removes links as it does on an instance. Without it, reads answer empty, adding a link throws, and removing one
 * removes nothing.
 *
 * <p>The service logs in as its service users through a factory serving the test's own resolver, which may read
 * and write everything. Link types are content: {@link #defineInternal} adds one under
 * {@value LinkManager#LINK_TYPES_PATH}.</p>
 *
 * <p>A module's tests use it through the {@code iap-links-api} test jar, in the module's {@code tests} profile,
 * beside the {@code iap-java-utils} one.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class LinkServices
{
    private final SlingContext context;

    private final LinkManagerImpl manager;

    private LinkServices(final SlingContext context, final LinkManagerImpl manager)
    {
        this.context = context;
        this.manager = manager;
    }

    /**
     * Registers the links service in a context, with the resource types its link definitions resolve through.
     *
     * @param context a context on {@code JCR_MOCK} or {@code JCR_OAK}, whose links are real references
     * @return the fixture, to define link types with
     */
    @NotNull
    public static LinkServices installIn(@NotNull final SlingContext context)
    {
        registerDefinitionTypes(context);
        // The factory outranks the repository's own, which the manager would otherwise bind
        context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.serving(context.resourceResolver()), Constants.SERVICE_RANKING, 1);
        return new LinkServices(context, context.registerInjectActivateService(new LinkManagerImpl()));
    }

    /**
     * Registers the resource types the link definitions resolve through, as the links bundle's initial content does.
     *
     * @param context the context to register them in
     */
    public static void registerDefinitionTypes(@NotNull final SlingContext context)
    {
        context.create().resource("/libs/link/InternalDefinition", "sling:resourceSuperType",
            LinkDefinition.RESOURCE_TYPE);
        context.create().resource("/libs/link/ExternalDefinition", "sling:resourceSuperType",
            LinkDefinition.RESOURCE_TYPE);
    }

    /**
     * Defines an internal link type, with no backlink and no restriction on what it links.
     *
     * @param name the type's name, such as {@code followUp}
     * @return the definition's resource
     * @throws PersistenceException if it cannot be created
     * @throws RepositoryException if it cannot be made referenceable
     */
    @NotNull
    public Resource defineInternal(@NotNull final String name) throws PersistenceException, RepositoryException
    {
        final Resource definition = this.context.create().resource(LinkManager.LINK_TYPES_PATH + "/" + name,
            "sling:resourceType", InternalLinkDefinition.RESOURCE_TYPE);
        definition.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
        // The manager reads the definitions once and keeps them until /LinkTypes changes, which the mock never tells it
        this.manager.onChange(List.of());
        return definition;
    }
}
