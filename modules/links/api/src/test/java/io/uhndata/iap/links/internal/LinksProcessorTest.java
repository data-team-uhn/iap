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

import java.io.StringReader;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonValue;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.links.testing.LinkServices;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link LinksProcessor}: how the links of serialized content are written.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class LinksProcessorTest
{
    private static final JsonValue EARLIER = Json.createValue("written earlier");

    private static final String RELATED = "/LinkTypes/related";

    /** The priority of the processor that serializes the children nobody has written yet. */
    private static final int DEEP_PRIORITY = 10;

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final LinksProcessor processor = new LinksProcessor();

    private Resource source;

    private Resource target;

    @BeforeEach
    void setUp() throws Exception
    {
        final LinkServices links = LinkServices.installIn(this.context);
        links.defineInternal("related");
        this.source = this.referenceable("/Things/a");
        this.target = this.referenceable("/Things/b");
    }

    @Test
    void runsByDefaultBeforeChildrenAreSerialized()
    {
        assertEquals("links", this.processor.getName());
        assertTrue(this.processor.isEnabledByDefault(this.source));
        assertTrue(this.processor.getPriority() < DEEP_PRIORITY);
    }

    @Test
    void namesTheTypeLabelAndTargetOfALink() throws Exception
    {
        this.source.adaptTo(Linkable.class).addLink(this.target.adaptTo(Content.class), "related", "see also");

        assertEquals(this.json("[{'type':'" + RELATED + "','label':'see also','reference':'/Things/b'}]"),
            this.write(this.container()));
    }

    @Test
    void writesTheValueOfALinkToAnotherSystem() throws Exception
    {
        this.source.adaptTo(Linkable.class).addLink(this.target.adaptTo(Content.class), "related", null);
        final Node link = this.container().addNode("chart", "link:ExternalLink");
        link.setProperty("type", this.context.resourceResolver().getResource(RELATED).adaptTo(Node.class));
        link.setProperty("value", "12345");

        assertTrue(((JsonArray) this.write(this.container())).contains(
            this.json("[{'type':'" + RELATED + "','value':'12345'}]").get(0)));
    }

    @Test
    void leavesOutATargetThatCannotBeRead() throws Exception
    {
        this.source.adaptTo(Linkable.class).addLink(this.target.adaptTo(Content.class), "related", "see also");
        this.context.resourceResolver().delete(this.target);

        assertEquals(this.json("[{'type':'" + RELATED + "','label':'see also'}]"), this.write(this.container()));
    }

    @Test
    void leavesOtherChildrenAsTheyAre() throws Exception
    {
        assertSame(EARLIER, this.write(this.target.adaptTo(Node.class)));
    }

    @Test
    void leavesLinksItCannotReadAsTheyAre() throws Exception
    {
        final Node unreadable = Mockito.mock(Node.class);
        Mockito.when(unreadable.isNodeType("link:Links")).thenThrow(new RepositoryException("gone"));

        assertSame(EARLIER, this.write(unreadable));
    }

    private JsonValue write(final Node child)
    {
        return this.processor.processChild(this.source.adaptTo(Node.class), child, EARLIER, null);
    }

    private Node container()
    {
        return this.source.getChild(LinkManager.CONTAINER_NAME).adaptTo(Node.class);
    }

    private JsonArray json(final String text)
    {
        return Json.createReader(new StringReader(text.replace('\'', '"'))).readArray();
    }

    private Resource referenceable(final String path) throws PersistenceException, RepositoryException
    {
        final Resource resource = this.context.create().resource(path, "sling:resourceType", Content.RESOURCE_TYPE);
        resource.adaptTo(Node.class).addMixin("mix:referenceable");
        this.context.resourceResolver().commit();
        return resource;
    }
}
