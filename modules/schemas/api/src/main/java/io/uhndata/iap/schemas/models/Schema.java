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
package io.uhndata.iap.schemas.models;

import java.util.Calendar;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.links.models.InternalLink;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.tags.models.Taggable;

/**
 * A Sling Model wrapping a {@code sch:Schema} node: a named schema. It holds the {@link FollowUpOffer follow-ups} it
 * offers, and its {@link SchemaVersion versions} hold what a submission is asked for.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = Schema.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class Schema extends Entity
{
    /** The {@code sling:resourceType} of a {@code sch:Schema} node. */
    public static final String RESOURCE_TYPE = "sch/Schema";

    /** The lifecycle tag of a schema, or of one of its versions, that is closed. */
    static final String RETIRED_TAG = "retired";

    /** The link type joining a schema to the one a kind of follow-up is filed on. */
    private static final String FOLLOW_UP_LINK_TYPE = "followUp";

    // Of two names that differ only in their number, the longer one holds the larger number
    private static final Comparator<SchemaVersion> OLDEST_FIRST =
        Comparator.comparing(SchemaVersion::getCreated, Comparator.nullsFirst(Comparator.<Calendar>naturalOrder()))
            .thenComparing(version -> version.getName().length())
            .thenComparing(SchemaVersion::getName);

    @ValueMapValue
    private String title;

    /**
     * The schema's name, as people read it.
     *
     * @return the title
     */
    @NotNull
    public String getTitle()
    {
        return this.title;
    }

    /**
     * Whether this schema is closed, and all of its versions with it.
     *
     * @return {@code true} if it carries the {@code retired} tag; {@code false} if it does not, or if the content
     *         cannot be read as {@code Taggable}
     */
    public boolean isRetired()
    {
        final Taggable tags = this.as(Taggable.class);
        return tags != null && tags.hasOwnTag(RETIRED_TAG);
    }

    /**
     * The versions of this schema.
     *
     * @return the versions, in stored order; empty if there are none
     */
    @NotNull
    public List<SchemaVersion> getVersions()
    {
        return this.getChildren(SchemaVersion.RESOURCE_TYPE, SchemaVersion.class);
    }

    /**
     * The versions of this schema, from the last created to the first. Versions created together, as shipped ones are,
     * go by the number in their name: {@code v10} is newer than {@code v9}.
     *
     * @return the versions; empty if there are none
     */
    @NotNull
    public List<SchemaVersion> getVersionsNewestFirst()
    {
        return this.getVersions().stream().sorted(OLDEST_FIRST.reversed()).toList();
    }

    /**
     * The follow-ups of a submission that can be started, whichever version of this schema the submission is filed on.
     * The label of each {@code followUp} link names the kind. A link without one offers nothing, since no request could
     * name it.
     *
     * @return the offers; empty if there are none. Several kinds may share a schema
     */
    @NotNull
    public List<FollowUpOffer> getFollowUps()
    {
        return Objects.requireNonNull(this.as(Linkable.class), "Any content holds links")
            .getLinks(FOLLOW_UP_LINK_TYPE).stream()
            // The link type is internal, so each of its links points at content in the repository
            .map(InternalLink.class::cast)
            .flatMap(this::readOffer)
            .toList();
    }

    /**
     * Whether submissions on this schema can be followed up by submissions on another, under any kind.
     *
     * @param followUp the other schema
     * @return {@code true} if one of {@link #getFollowUps the offers} is filed on it
     */
    public boolean offersFollowUpsOn(@NotNull final Schema followUp)
    {
        return this.getFollowUps().stream().anyMatch(offer -> offer.schema().getPath().equals(followUp.getPath()));
    }

    private Stream<FollowUpOffer> readOffer(final InternalLink link)
    {
        final String kind = link.getLabel();
        final Content target = link.getDestination();
        if (kind == null || target == null || !target.isOfType(RESOURCE_TYPE)) {
            return Stream.empty();
        }
        return Stream.ofNullable(target.as(Schema.class)).map(schema -> new FollowUpOffer(kind, schema));
    }

    /**
     * The version that takes new submissions.
     *
     * @return the version carrying the {@code active} tag; {@code null} if none does
     */
    @Nullable
    public SchemaVersion getActiveVersion()
    {
        return this.getVersions().stream()
            .filter(SchemaVersion::isActive)
            .findFirst()
            .orElse(null);
    }
}
