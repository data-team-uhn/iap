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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;

/**
 * What a follow-up of a submission leaves empty because its schema was not linked to the version the submission was
 * filed against.
 *
 * @param followUp the follow-up's schema version
 * @param original the version of the original submission
 * @param parts the parts of the follow-up's version that start from the original's schema, and that nothing in this
 *            version of it fills
 * @version $Id$
 * @since 0.1.0
 */
record FollowUpGap(SchemaVersion followUp, SchemaVersion original, List<CarriedPart> parts)
{
    private static final String FOLLOW_UP_LINK_TYPE = "followUp";

    /**
     * Finds the gaps in follow-ups of submissions on a version, and those in follow-ups filed on the version itself.
     * The first are looked for while the version is active, in the follow-ups it offers that can be started. The
     * second are looked for until the version is retired, against the active version of each schema that offers it.
     *
     * @param version a schema version
     * @return the gaps with at least one part; empty if there are none
     */
    static List<FollowUpGap> findGapsAround(final SchemaVersion version)
    {
        return Stream.concat(findGapsInFollowUpsOf(version), findGapsIn(version))
            .filter(gap -> !gap.parts().isEmpty())
            .toList();
    }

    private static Stream<FollowUpGap> findGapsInFollowUpsOf(final SchemaVersion original)
    {
        if (!original.isActive()) {
            return Stream.empty();
        }
        return findSchemasOfferedBy(original)
            .map(Schema::getActiveVersion)
            .filter(Objects::nonNull)
            .filter(SchemaVersion::isOpen)
            .map(followUp -> findGapBetween(followUp, CarriedPart.readPartsOf(followUp), original));
    }

    private static Stream<FollowUpGap> findGapsIn(final SchemaVersion followUp)
    {
        if (followUp.isRetired()) {
            return Stream.empty();
        }
        final List<CarriedPart> parts = CarriedPart.readPartsOf(followUp);
        final String schema = followUp.requireSchema().getPath();
        return keepOneOfEach(parts.stream().flatMap(CarriedPart::getSourceSchemas))
            .map(Schema::getActiveVersion)
            .filter(Objects::nonNull)
            .filter(original -> findSchemasOfferedBy(original).anyMatch(offered -> schema.equals(offered.getPath())))
            .map(original -> findGapBetween(followUp, parts, original));
    }

    /** The schemas a version offers follow-ups on. Several kinds of follow-up may share one. */
    private static Stream<Schema> findSchemasOfferedBy(final SchemaVersion original)
    {
        return keepOneOfEach(
            Objects.requireNonNull(original.as(Linkable.class), "Any content holds links")
                .getDestinations(FOLLOW_UP_LINK_TYPE).stream()
                .map(schema -> schema.as(Schema.class)));
    }

    /** Reading a schema twice gives two models that are not equal, so {@code distinct()} would keep both. */
    private static Stream<Schema> keepOneOfEach(final Stream<Schema> schemas)
    {
        return schemas
            .collect(Collectors.toMap(Schema::getPath, Function.identity(), (first, again) -> first,
                LinkedHashMap::new))
            .values().stream();
    }

    private static FollowUpGap findGapBetween(final SchemaVersion followUp, final List<CarriedPart> parts,
        final SchemaVersion original)
    {
        final Schema schema = original.requireSchema();
        return new FollowUpGap(followUp, original, parts.stream()
            .filter(part -> part.startsFrom(schema) && !part.isFilledFrom(original))
            .toList());
    }
}
