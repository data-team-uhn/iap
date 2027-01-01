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

import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.editing.internal.PartNames;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;

/**
 * A part of a schema version, such as a question, with the parts a follow-up fills it from. Each {@code carriesOver}
 * link names one of them, in one version of the original's schema. Nothing fills the part in a follow-up of a
 * submission on a version it has no link into.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class CarriedPart
{
    /** What the path of every live schema part starts with. An archived part keeps its links, and those to it. */
    static final String LIVE_SCHEMAS_PATH = "/Schemas/";

    /** The type of the links from a part to what it starts from. */
    static final String CARRIES_OVER_LINK_TYPE = "carriesOver";

    private final SchemaPart part;

    private final List<SchemaPart> sources;

    /**
     * Reads what a part starts from.
     *
     * @param part a part of a live schema version
     */
    CarriedPart(final SchemaPart part)
    {
        this.part = part;
        this.sources = keepLiveParts(asLinkable(part).getDestinations(CARRIES_OVER_LINK_TYPE).stream()).toList();
    }

    /**
     * Reads all the parts of a version, those that start from nothing included.
     *
     * @param version a schema version
     * @return its parts, at any depth
     */
    static List<CarriedPart> readPartsOf(final SchemaVersion version)
    {
        return version.getParts().stream().map(CarriedPart::new).toList();
    }

    /**
     * Finds the parts linked to any other version of the same schema, in every version of every live schema. The link
     * may be of any type, so a part found may start from nothing.
     *
     * @param original a version of the original's schema
     * @return the parts, each once
     */
    static List<CarriedPart> findPartsLinkedToSiblingsOf(final SchemaVersion original)
    {
        final Stream<Content> linked = original.requireSchema().getVersions().stream()
            .filter(version -> !version.getPath().equals(original.getPath()))
            .flatMap(version -> version.getParts().stream())
            .flatMap(source -> asLinkable(source).getBacklinks().stream())
            .map(InternalLink::getSource);
        // A part comes once for each of its links
        return keepLiveParts(linked)
            .filter(new FirstOfEach<>())
            .map(CarriedPart::new)
            .toList();
    }

    /**
     * The part itself.
     *
     * @return a part of a schema version
     */
    SchemaPart getPart()
    {
        return this.part;
    }

    /**
     * The version this part belongs to.
     *
     * @return its version
     */
    SchemaVersion getVersion()
    {
        return versionOf(this.part);
    }

    /**
     * The schemas this part starts from.
     *
     * @return the schema of each part it starts from, each once
     */
    Stream<Schema> getSourceSchemas()
    {
        return this.sources.stream()
            .map(CarriedPart::versionOf)
            .map(SchemaVersion::requireSchema)
            .filter(new FirstOfEach<>());
    }

    /**
     * Whether this part starts from anything.
     *
     * @return {@code true} if it has a link to a live part
     */
    boolean hasSources()
    {
        return !this.sources.isEmpty();
    }

    /**
     * Whether this part has a link into a schema, or into one version of it.
     *
     * @param original the original's schema or a version of it
     * @return {@code true} if one of the parts it starts from is there
     */
    boolean startsFrom(final Content original)
    {
        return this.findSourcesIn(original).findAny().isPresent();
    }

    /**
     * Whether a follow-up of a submission on a version can have this part filled. A link to a part that takes another
     * kind of answer fills nothing.
     *
     * @param original a version of the original's schema
     * @return {@code true} if this part starts from one of that version that takes the same answer
     */
    boolean isFilledFrom(final SchemaVersion original)
    {
        return this.findSourcesIn(original).anyMatch(this.part::isCompatibleWith);
    }

    /**
     * The part of a version this one could start from, and does not yet. It is at the same place as a part this one
     * starts from in another version of the same schema, and this one can start from it. The newest of the versions
     * this part has a link into decides, since the links into older ones may record a choice that was replaced.
     *
     * @param original a version of the original's schema
     * @return a part of that version; {@code null} if none matches, or if this part already has a link into it
     */
    SchemaPart findMatchIn(final SchemaVersion original)
    {
        if (this.startsFrom(original)) {
            return null;
        }
        return original.requireSchema().getVersionsNewestFirst().stream()
            .filter(this::startsFrom)
            .limit(1)
            .flatMap(version -> this.findSourcesIn(version)
                .map(source -> PartNames.pathIn(source.getPath(), version.getPath())))
            .map(place -> original.getChild(place, SchemaPart.RESOURCE_TYPE, SchemaPart.class))
            .filter(Objects::nonNull)
            .filter(this.part::canStartFrom)
            .findFirst()
            .orElse(null);
    }

    /**
     * The version a part belongs to.
     *
     * @param part a part of a live schema version
     * @return its version
     */
    static SchemaVersion versionOf(final SchemaPart part)
    {
        return Objects.requireNonNull(part.getEntity(), "A live part is stored in a version").as(SchemaVersion.class);
    }

    /**
     * What this part starts from in a schema, or in one version of it.
     *
     * @param original the original's schema or a version of it
     * @return the parts it starts from there
     */
    Stream<SchemaPart> findSourcesIn(final Content original)
    {
        return this.sources.stream().filter(source -> source.getPath().startsWith(original.getPath() + "/"));
    }

    private static Stream<SchemaPart> keepLiveParts(final Stream<Content> contents)
    {
        return contents
            .filter(Objects::nonNull)
            .filter(content -> content.getPath().startsWith(LIVE_SCHEMAS_PATH))
            .filter(content -> content.isOfType(SchemaPart.RESOURCE_TYPE))
            .map(content -> content.as(SchemaPart.class));
    }

    private static Linkable asLinkable(final Content content)
    {
        return Objects.requireNonNull(content.as(Linkable.class), "Any content holds links");
    }
}
