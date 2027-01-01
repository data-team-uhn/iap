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
package io.uhndata.iap.links.internal;

import java.util.List;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.version.VersionManager;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.InternalLinkDefinition;
import io.uhndata.iap.links.models.Link;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for giving a first link to content that is checked in, which accepts no links container until what holds
 * its versions is checked out. They need a repository with versions.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class CheckedInOwnerTest
{
    private static final String VERSIONED = "/versioned";

    private static final String PART = VERSIONED + "/form/question";

    private static final String TARGET = "/target";

    private static final String RELATED = "related";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private VersionManager versions;

    @BeforeEach
    void setUp() throws RepositoryException, PersistenceException
    {
        this.context.addModelsForClasses(Content.class, Linkable.class, InternalLinkDefinition.class,
            InternalLink.class);
        LinkServices.installIn(this.context).defineInternal(RELATED);
        final Session session = this.context.resourceResolver().adaptTo(Session.class);
        final Node versioned = session.getRootNode().addNode("versioned");
        versioned.addMixin("mix:versionable");
        versioned.addNode("form").addNode("question");
        // A type that declares no children
        versioned.addNode("closed", "nt:query");
        session.getRootNode().addNode("target").addMixin("mix:referenceable");
        session.save();
        this.versions = session.getWorkspace().getVersionManager();
        this.versions.checkin(VERSIONED);
    }

    @Test
    void linksFromWhatIsVersionable() throws Exception
    {
        this.assertCanBeLinked(VERSIONED);
    }

    @Test
    void linksFromWhatTheVersionableHolds() throws Exception
    {
        this.assertCanBeLinked(PART);
    }

    @Test
    void staysCheckedInWhenItCannotHoldLinks() throws Exception
    {
        final Linkable closed = this.linksOf(VERSIONED + "/closed");
        final Content target = this.context.resourceResolver().getResource(TARGET).adaptTo(Content.class);

        // The service's commit fails first, and then the one that would save the link
        closed.addLink(target, RELATED, null);
        assertThrows(PersistenceException.class, () -> this.context.resourceResolver().commit());

        assertFalse(this.versions.isCheckedOut(VERSIONED));
    }

    private void assertCanBeLinked(final String owner) throws Exception
    {
        this.linksOf(owner).addLink(this.context.resourceResolver().getResource(TARGET).adaptTo(Content.class),
            RELATED, null);
        this.context.resourceResolver().commit();

        final List<Link> links = this.linksOf(owner).getLinks(RELATED);
        assertEquals(1, links.size());
        assertEquals(TARGET, ((InternalLink) links.get(0)).getDestination().getPath());
        assertFalse(this.versions.isCheckedOut(VERSIONED));
    }

    private Linkable linksOf(final String path)
    {
        return this.context.resourceResolver().getResource(path).adaptTo(Linkable.class);
    }
}
