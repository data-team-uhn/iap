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

import java.util.function.Function;

import javax.jcr.ItemNotFoundException;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;

import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonArrayBuilder;
import jakarta.json.JsonObject;
import jakarta.json.JsonObjectBuilder;
import jakarta.json.JsonValue;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.links.models.ExternalLink;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Link;
import io.uhndata.iap.serialization.spi.ResourceJsonProcessor;

/**
 * Writes the links of serialized content as a list naming the type and target of each. {@code dereference} would
 * inline each target, with everything it holds and links to in turn. The processor is named {@code links} and is on by
 * default.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(immediate = true)
public class LinksProcessor implements ResourceJsonProcessor
{
    private static final String CONTAINER_TYPE = "link:Links";

    @Override
    public String getName()
    {
        return "links";
    }

    @Override
    public int getPriority()
    {
        // Before `deep` (10), which leaves alone a child already written
        return 5;
    }

    @Override
    public boolean isEnabledByDefault(final Resource resource)
    {
        return true;
    }

    @Override
    public JsonValue processChild(final Node node, final Node child, final JsonValue input,
        final Function<Node, JsonValue> serializeNode)
    {
        try {
            return child.isNodeType(CONTAINER_TYPE) ? listLinks(child) : input;
        } catch (final RepositoryException e) {
            // Links that cannot be read are left to the other processors
            return input;
        }
    }

    private static JsonArray listLinks(final Node container) throws RepositoryException
    {
        final JsonArrayBuilder links = Json.createArrayBuilder();
        final NodeIterator held = container.getNodes();
        while (held.hasNext()) {
            links.add(describe(held.nextNode()));
        }
        return links.build();
    }

    private static JsonObject describe(final Node link) throws RepositoryException
    {
        final JsonObjectBuilder json = Json.createObjectBuilder();
        addPath(json, link, Link.TYPE_PROPERTY);
        addText(json, link, Link.LABEL_PROPERTY);
        addPath(json, link, InternalLink.REFERENCE_PROPERTY);
        addText(json, link, ExternalLink.VALUE_PROPERTY);
        return json.build();
    }

    private static void addText(final JsonObjectBuilder json, final Node link, final String property)
        throws RepositoryException
    {
        if (link.hasProperty(property)) {
            json.add(property, link.getProperty(property).getString());
        }
    }

    private static void addPath(final JsonObjectBuilder json, final Node link, final String reference)
        throws RepositoryException
    {
        if (link.hasProperty(reference)) {
            try {
                json.add(reference, link.getProperty(reference).getNode().getPath());
            } catch (final ItemNotFoundException e) {
                // A target that was deleted, or that the reader may not see, is left out
            }
        }
    }
}
