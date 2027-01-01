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
package io.uhndata.iap.schemas.editing.internal.followups;

import java.util.Objects;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.editing.internal.PartNames;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.workflows.api.InvalidPayloadException;

/**
 * Changes what a part of a follow-up starts from. The caller commits the changes. The version the part belongs to may
 * be checked in, since links are not versioned.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class PartLinker
{
    private final SchemaPart part;

    private final Linkable links;

    /**
     * Prepares to change what a part starts from.
     *
     * @param part a part of a schema version
     */
    PartLinker(final SchemaPart part)
    {
        this.part = part;
        this.links = Objects.requireNonNull(part.as(Linkable.class), "Any content holds links");
    }

    /**
     * Has the part start from another part as well.
     *
     * @param source the part to start from
     * @throws InvalidPayloadException when the link type does not accept the two parts
     */
    void link(final SchemaPart source) throws InvalidPayloadException
    {
        try {
            this.links.addLink(source, CarriedPart.CARRIES_OVER_LINK_TYPE, null);
        } catch (final IllegalArgumentException e) {
            throw new InvalidPayloadException("Cannot link " + this.part.getPath() + " to " + source.getPath() + ": "
                + e.getMessage());
        }
    }

    /**
     * Has the part start from what is at one place in every published version of a schema, instead of what it starts
     * from there. A version keeps its links if it has nothing at that place, or nothing the part can start from. A
     * draft is left alone: it gets its link when it is published.
     *
     * @param source the part at that place in one version of the schema
     * @throws InvalidPayloadException when the link type does not accept the two parts
     */
    void linkInEveryPublishedVersion(final SchemaPart source) throws InvalidPayloadException
    {
        final SchemaVersion chosen = CarriedPart.versionOf(source);
        final String place = PartNames.pathIn(source.getPath(), chosen.getPath());
        for (final SchemaVersion version : chosen.requireSchema().getVersions()) {
            final SchemaPart match = version.getChild(place, SchemaPart.RESOURCE_TYPE, SchemaPart.class);
            if (version.isPublished() && match != null && this.part.canStartFrom(match)) {
                this.unlinkFrom(version);
                this.link(match);
            }
        }
    }

    /**
     * Has the part start from nothing in a schema, or in one version of it.
     *
     * @param original the original's schema or a version of it
     */
    void unlinkFrom(final Content original)
    {
        this.links.getLinks(CarriedPart.CARRIES_OVER_LINK_TYPE).stream()
            .map(InternalLink.class::cast)
            .filter(link -> leadsInto(original, link))
            .forEach(InternalLink::remove);
    }

    private static boolean leadsInto(final Content original, final InternalLink link)
    {
        final Content destination = link.getDestination();
        return destination != null && destination.getPath().startsWith(original.getPath() + "/");
    }
}
