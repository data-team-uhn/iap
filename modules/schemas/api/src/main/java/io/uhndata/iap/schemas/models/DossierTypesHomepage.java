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

import io.uhndata.iap.autodoc.api.AutoDocumentable;
import io.uhndata.iap.content.models.Content;

/**
 * A Sling Model wrapping the {@code sch:DossierTypesHomepage} node at {@code /DossierTypes}: the kinds of dossier a
 * schema version may file its submissions in. It serves their catalogue at {@code /DossierTypes.doc.json} and
 * {@code /DossierTypes.doc.md}, titled and introduced by the node's {@code title} and {@code description}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, adapters = { DossierTypesHomepage.class, AutoDocumentable.class },
    resourceType = DossierTypesHomepage.RESOURCE_TYPE, defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class DossierTypesHomepage extends Content implements AutoDocumentable
{
    /** The {@code sling:resourceType} of the {@code sch:DossierTypesHomepage} node. */
    public static final String RESOURCE_TYPE = "sch/DossierTypesHomepage";

    @ValueMapValue
    private String title;

    @ValueMapValue
    private String description;

    /**
     * The dossier types.
     *
     * @return the types, in stored order; empty if there are none
     */
    @NotNull
    public List<DossierType> getDossierTypes()
    {
        return this.getChildren(DossierType.RESOURCE_TYPE, DossierType.class);
    }

    @Override
    @NotNull
    public String getDocumentationTitle()
    {
        return this.title;
    }

    @Override
    @Nullable
    public String getDocumentationIntro()
    {
        return this.description;
    }

    @Override
    @NotNull
    public List<DossierType> getDocumentedItems()
    {
        return this.getDossierTypes();
    }
}
