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
package io.uhndata.iap.submissions.internal;

import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.spi.PartLink;

/**
 * Finds what joins a follow-up's schema version to the one its original was filed against. A link points at one part
 * of one version, so a part may hold several, one for each version it can start from. Only those into the original's
 * version count.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class CarryOverLinks
{
    /** The link type joining a part of a follow-up's schema to the part of the original's it starts from. */
    private static final String CARRIES_OVER_LINK_TYPE = "carriesOver";

    private final String originalParts;

    /**
     * Looks for links into one schema version.
     *
     * @param original the schema version of the submission followed
     */
    public CarryOverLinks(final SchemaVersion original)
    {
        this.originalParts = original.getPath() + "/";
    }

    /**
     * The linked parts of a follow-up's schema version, at any depth.
     *
     * @param followUp the schema version of the follow-up
     * @return each part linked into the original's version, with the part it starts from; empty if none is
     */
    public List<PartLink> from(final SchemaVersion followUp)
    {
        return partsOf(followUp).flatMap(this::linkOf).toList();
    }

    private static Stream<Content> partsOf(final Content parent)
    {
        return parent.getChildren(Content.class).stream()
            .filter(child -> !LinkManager.CONTAINER_NAME.equals(child.getName()))
            .flatMap(child -> Stream.concat(Stream.of(child), partsOf(child)));
    }

    /** A part's link into the original's version. If it has several, only one counts, and which one is not defined. */
    private Stream<PartLink> linkOf(final Content part)
    {
        return Objects.requireNonNull(part.as(Linkable.class), "Any content holds links")
            .getLinks(CARRIES_OVER_LINK_TYPE).stream()
            // The link type is internal, so each of its links points at content in the repository
            .map(InternalLink.class::cast)
            .map(InternalLink::getDestination)
            .filter(Objects::nonNull)
            .filter(source -> source.getPath().startsWith(this.originalParts))
            .limit(1)
            .map(source -> new PartLink(part, source));
    }
}
