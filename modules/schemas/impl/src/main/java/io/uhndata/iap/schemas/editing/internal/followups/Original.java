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

import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;

/**
 * A schema whose submissions can be followed up by those of another, with what the follow-up's parts may start from.
 *
 * @param schema the schema
 * @param version its active version
 * @param parts the parts of that version of a type that can carry over
 * @version $Id$
 * @since 0.1.0
 */
record Original(Schema schema, SchemaVersion version, List<SchemaPart> parts)
{
    /**
     * Finds the schemas that offer follow-ups filed on a schema. One with no active version is left out, since none of
     * its parts can be picked.
     *
     * @param followUp the schema the follow-ups are filed on
     * @return the originals, each once; empty if no schema with an active version offers it
     */
    static List<Original> findOriginalsOf(final Schema followUp)
    {
        return Objects.requireNonNull(followUp.as(Linkable.class), "Any content holds links").getBacklinks().stream()
            .map(InternalLink::getSource)
            .filter(Objects::nonNull)
            .filter(source -> source.getPath().startsWith(CarriedPart.LIVE_SCHEMAS_PATH))
            .filter(source -> source.isOfType(Schema.RESOURCE_TYPE))
            .map(source -> source.as(Schema.class))
            // A schema comes once for each kind it offers
            .filter(new FirstOfEach<>())
            .filter(schema -> schema.offersFollowUpsOn(followUp))
            .flatMap(Original::read)
            .toList();
    }

    /**
     * What a part of the follow-up can start from.
     *
     * @param part a part of a version of the follow-up's schema
     * @return the parts of this original it can start from; empty if there are none
     */
    List<SchemaPart> findChoicesFor(final SchemaPart part)
    {
        return this.parts.stream().filter(part::canStartFrom).toList();
    }

    private static Stream<Original> read(final Schema schema)
    {
        return Stream.ofNullable(schema.getActiveVersion()).map(version -> new Original(schema, version,
            version.getParts().stream().filter(SchemaPart::mayCarryOver).toList()));
    }
}
