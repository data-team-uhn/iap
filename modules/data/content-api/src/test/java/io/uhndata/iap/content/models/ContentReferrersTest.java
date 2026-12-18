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
package io.uhndata.iap.content.models;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.PropertyType;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.security.Privilege;

import org.apache.jackrabbit.api.JackrabbitSession;
import org.apache.jackrabbit.api.security.user.User;
import org.apache.jackrabbit.commons.jackrabbit.authorization.AccessControlUtils;
import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Content#getReferrers}, on a real repository, which the reverse lookup of references needs.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class ContentReferrersTest
{
    private static final String PROPERTY = "dossier";

    private static final String READER = "reader";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private Session session;

    private Node target;

    @BeforeEach
    void setUp() throws RepositoryException
    {
        this.context.addModelsForClasses(Content.class);
        this.session = this.context.resourceResolver().adaptTo(Session.class);
        final Node content = this.session.getRootNode().addNode("content", "nt:unstructured");
        this.target = content(content, "target");
        this.target.addMixin("mix:referenceable");
        this.session.save();
    }

    @Test
    void findsTheContentReferringToItThroughTheProperty() throws RepositoryException
    {
        refer(content(parent(), "first"), PROPERTY, PropertyType.REFERENCE);
        refer(content(parent(), "second"), PROPERTY, PropertyType.REFERENCE);
        refer(content(parent(), "elsewhere"), "other", PropertyType.REFERENCE);
        this.session.save();

        assertEquals(List.of("/content/first", "/content/second"), pathsOf(this.context.resourceResolver()));
    }

    @Test
    void ignoresWeakReferences() throws RepositoryException
    {
        refer(content(parent(), "weak"), PROPERTY, PropertyType.WEAKREFERENCE);
        this.session.save();

        assertTrue(pathsOf(this.context.resourceResolver()).isEmpty());
    }

    @Test
    void isEmptyWhenNothingRefersToIt()
    {
        assertTrue(pathsOf(this.context.resourceResolver()).isEmpty());
    }

    @Test
    void skipsWhatDoesNotAdaptToTheModel() throws RepositoryException
    {
        refer(content(parent(), "first"), PROPERTY, PropertyType.REFERENCE);
        this.session.save();

        assertTrue(this.context.resourceResolver().getResource("/content/target").adaptTo(Content.class)
            .getReferrers(PROPERTY, Unregistered.class).isEmpty());
    }

    @Test
    void leavesOutWhatTheSessionCannotRead() throws RepositoryException, LoginException
    {
        refer(content(parent(), "visible"), PROPERTY, PropertyType.REFERENCE);
        final Node hidden = content(parent(), "hidden");
        refer(hidden, PROPERTY, PropertyType.REFERENCE);
        final User reader = ((JackrabbitSession) this.session).getUserManager().createUser(READER, READER);
        AccessControlUtils.addAccessControlEntry(this.session, "/", reader.getPrincipal(),
            new String[] { Privilege.JCR_READ }, true);
        AccessControlUtils.addAccessControlEntry(this.session, hidden.getPath(), reader.getPrincipal(),
            new String[] { Privilege.JCR_READ }, false);
        this.session.save();

        try (ResourceResolver resolver = this.context.getService(ResourceResolverFactory.class)
            .getResourceResolver(Map.of(ResourceResolverFactory.USER, READER,
                ResourceResolverFactory.PASSWORD, READER.toCharArray()))) {
            assertEquals(List.of("/content/visible"), pathsOf(resolver));
        }
    }

    private Node parent() throws RepositoryException
    {
        return this.session.getNode("/content");
    }

    private List<String> pathsOf(final ResourceResolver resolver)
    {
        return resolver.getResource("/content/target").adaptTo(Content.class)
            .getReferrers(PROPERTY, Content.class).stream()
            .map(Content::getPath)
            .sorted()
            .collect(Collectors.toList());
    }

    private void refer(final Node source, final String property, final int type) throws RepositoryException
    {
        final boolean weak = type == PropertyType.WEAKREFERENCE;
        source.setProperty(property, this.session.getValueFactory().createValue(this.target, weak));
    }

    private static Node content(final Node parent, final String name) throws RepositoryException
    {
        final Node node = parent.addNode(name, "nt:unstructured");
        node.setProperty("sling:resourceType", Content.RESOURCE_TYPE);
        return node;
    }

    /** A model no resource adapts to, since it is never registered. */
    private static final class Unregistered extends Content
    {
    }
}
