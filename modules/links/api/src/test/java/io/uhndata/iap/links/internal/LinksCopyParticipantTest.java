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

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.Link;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link LinksCopyParticipant}: which links go into a copy of the content holding them.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class LinksCopyParticipantTest
{
    private static final String COPIED_TYPE = "carriesOver";

    private static final String UNCOPIED_TYPE = "copiedFrom";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private LinksCopyParticipant participant;

    private Resource owner;

    private Resource target;

    @BeforeEach
    void setUp() throws Exception
    {
        final LinkServices links = LinkServices.installIn(this.context);
        links.defineInternal(COPIED_TYPE).adaptTo(Node.class).setProperty("copied", true);
        links.defineInternal(UNCOPIED_TYPE);
        this.participant = this.context.registerInjectActivateService(LinksCopyParticipant.class);
        this.owner = this.referenceable("/Things/a");
        this.target = this.referenceable("/Things/b");
    }

    @Test
    void copiesALinkWhoseTypeIsCopied() throws Exception
    {
        assertFalse(this.participant.skips(this.link(COPIED_TYPE)));
    }

    @Test
    void leavesOutALinkWhoseTypeIsNotCopied() throws Exception
    {
        assertTrue(this.participant.skips(this.link(UNCOPIED_TYPE)));
    }

    @Test
    void leavesOutALinkWithoutAType() throws Exception
    {
        assertTrue(this.participant.skips(this.brokenLink()));
    }

    @Test
    void leavesOutALinkWhoseTypeIsNoLinkDefinition() throws Exception
    {
        final Node broken = this.brokenLink();
        broken.setProperty(Link.TYPE_PROPERTY, this.target.adaptTo(Node.class));

        assertTrue(this.participant.skips(broken));
    }

    @Test
    void leavesEverythingButLinksToTheCopy() throws Exception
    {
        final Node container = this.link(UNCOPIED_TYPE).getParent();

        assertFalse(this.participant.skips(container));
        assertFalse(this.participant.skips(this.target.adaptTo(Node.class)));
    }

    /** Links the owner to the target, and returns the link's node. */
    private Node link(final String type)
    {
        final Link link = this.owner.adaptTo(Linkable.class).addLink(this.target.adaptTo(Content.class), type, null);
        return this.context.resourceResolver().getResource(link.getPath()).adaptTo(Node.class);
    }

    /** A node beside the owner's links that holds nothing. */
    private Node brokenLink() throws RepositoryException
    {
        return this.owner.adaptTo(Node.class).addNode(LinkManager.CONTAINER_NAME, "nt:unstructured")
            .addNode("broken", "nt:unstructured");
    }

    private Resource referenceable(final String path) throws PersistenceException, RepositoryException
    {
        final Resource resource = this.context.create().resource(path, "sling:resourceType", Content.RESOURCE_TYPE);
        resource.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
        return resource;
    }
}
