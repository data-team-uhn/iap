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

import java.util.List;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.autodoc.api.DocumentedItem;
import io.uhndata.iap.content.models.Content;

/**
 * A Sling Model wrapping a {@code sch:DossierType} node: a kind of dossier, such as a study, which groups a protocol
 * with its renewals and amendments. A {@link SchemaVersion} names the one its submissions are filed in.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = DossierType.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class DossierType extends Content implements DocumentedItem
{
    /** The {@code sling:resourceType} of a {@code sch:DossierType} node. */
    public static final String RESOURCE_TYPE = "sch/DossierType";

    @ValueMapValue
    private String label;

    @ValueMapValue
    private String description;

    @ValueMapValue
    private String creation;

    /**
     * What a dossier of this type is called.
     *
     * @return the label, such as "Study"
     */
    @NotNull
    public String getLabel()
    {
        return this.label;
    }

    /**
     * What dossiers of this type hold, for whoever picks the type.
     *
     * @return the description; {@code null} if there is none
     */
    @Override
    @Nullable
    public String getDescription()
    {
        return this.description;
    }

    /**
     * When a submission filed in a dossier of this type gets its dossier.
     *
     * @return the creation policy; {@link DossierCreation#ALWAYS} when none is set
     */
    @NotNull
    public DossierCreation getCreation()
    {
        return DossierCreation.named(this.creation);
    }

    @Override
    @NotNull
    public String getDocumentationLabel()
    {
        return this.getLabel();
    }

    @Override
    @NotNull
    public List<String> getDocumentationDetails()
    {
        return List.of("**Created**: " + this.getCreation().getMoment());
    }
}
