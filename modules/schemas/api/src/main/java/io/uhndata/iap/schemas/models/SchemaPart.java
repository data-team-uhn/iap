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

import java.util.Objects;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;

/**
 * The base of the models of what a schema version is made of: its {@link Requirement}s, the {@link FormItem}s of its
 * forms, and the {@link Validation}s of its requirements.
 *
 * <p>This class is not a Sling Model itself. Each subtype lists {@code SchemaPart} among its {@code adapters}, so
 * {@code resource.adaptTo(SchemaPart.class)} returns the model of the resource's own type, with its own fields.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public abstract class SchemaPart extends EntityPart
{
    /** The {@code sling:resourceType} of a {@code sch:SchemaPart} node. */
    public static final String RESOURCE_TYPE = "sch/SchemaPart";

    private static final String CARRIES_OVER_SETTING = "carriesOver";

    private static final String SUPER_TYPE_PROPERTY = "sling:resourceSuperType";

    /**
     * Whether what a submission gives for another part can also be given for this one, as when a follow-up starts from
     * the submission it follows. Parts of one type are compatible, unless their type says otherwise.
     *
     * @param other any content, such as a part of another schema version
     * @return {@code true} if it takes the same kind of answer as this part
     */
    public boolean isCompatibleWith(@NotNull final Content other)
    {
        return this.getType().equals(other.getType());
    }

    /**
     * Whether parts of this type can start from a part of another schema, as a follow-up's question starts from the
     * answer to one of the original's. The type says so with {@code carriesOver} in its own entry under {@code /libs},
     * such as {@code /libs/sch/Question}. A type that says nothing takes what the type it extends says.
     *
     * @return {@code true} if they can; {@code false} if no type says so
     */
    public boolean mayCarryOver()
    {
        return Stream.iterate(this.getType(), Objects::nonNull,
            type -> this.readTypeSetting(type, SUPER_TYPE_PROPERTY, String.class))
            .map(type -> this.readTypeSetting(type, CARRIES_OVER_SETTING, Boolean.class))
            .filter(Objects::nonNull)
            .findFirst()
            .orElse(false);
    }

    /**
     * Whether this part can start from another: its type lets it, and what a submission gives for the other can also
     * be given for this one.
     *
     * @param other any content, such as a part of another schema version
     * @return {@code true} if both hold
     */
    public boolean canStartFrom(@NotNull final Content other)
    {
        return this.mayCarryOver() && this.isCompatibleWith(other);
    }

    /**
     * What a type's own entry says. A type can have an entry under each root of the search path. Each is read, and not
     * only the first, because a servlet bound to the type adds one that says nothing.
     */
    private <T> T readTypeSetting(final String type, final String name, final Class<T> as)
    {
        final ResourceResolver resolver = this.resource.getResourceResolver();
        return Stream.of(resolver.getSearchPath())
            .map(root -> resolver.getResource(root + type))
            .filter(Objects::nonNull)
            .map(Resource::getValueMap)
            .map(entry -> entry.get(name, as))
            .filter(Objects::nonNull)
            .findFirst()
            .orElse(null);
    }

    /**
     * This part, then every part it holds, at any depth.
     *
     * @return the parts, in stored order, each before the parts it holds
     */
    Stream<SchemaPart> streamWithParts()
    {
        return Stream.concat(Stream.of(this),
            this.getChildren(SchemaPart.RESOURCE_TYPE, SchemaPart.class).stream().flatMap(SchemaPart::streamWithParts));
    }
}
