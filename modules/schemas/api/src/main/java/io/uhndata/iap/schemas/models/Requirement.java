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
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.conditions.models.Condition;
import io.uhndata.iap.conditions.models.Conditionable;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.utils.Referenceable;

/**
 * The base of the models of what a submission must fulfill, such as a form to answer or a document to provide. Each
 * kind of requirement is a subtype that adds its own fields. Any requirement may carry one {@link Condition} deciding
 * whether it applies to a submission.
 *
 * <p>This class is not a Sling Model itself. A subtype lists {@code Requirement} among its {@code adapters}, so
 * {@code resource.adaptTo(Requirement.class)} returns the model of the resource's own type, with its own fields.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public abstract class Requirement extends EntityPart implements Conditionable, Referenceable
{
    /** The {@code sling:resourceType} of a {@code sch:Requirement} node. */
    public static final String RESOURCE_TYPE = "sch/Requirement";

    /** The child holding the reference text a model is shown, when there is one. */
    private static final String TEMPLATE_CHILD = "template";

    @ValueMapValue
    private String label;

    @ValueMapValue
    private String description;

    @ValueMapValue
    private String templatePath;

    /**
     * The requirement's short name, such as "Patient consent".
     *
     * @return the label
     */
    @NotNull
    public String getLabel()
    {
        return this.label;
    }

    /**
     * What the submitter reads about what is expected.
     *
     * @return the description; {@code null} if there is none
     */
    @Nullable
    public String getDescription()
    {
        return this.description;
    }

    /**
     * The checks a model makes on this requirement.
     *
     * @return the validations, in stored order; empty if there are none
     */
    @NotNull
    public List<Validation> getValidations()
    {
        return this.getChildren(Validation.RESOURCE_TYPE, Validation.class);
    }

    @Override
    @Nullable
    public Condition getCondition()
    {
        return this.getChild("cond:condition", Condition.class);
    }

    @Override
    @NotNull
    public String getIdentifier()
    {
        return this.identifier;
    }

    /**
     * The names of the document requirements whose uploads a model reads for this requirement.
     *
     * @return the names, in the order they are read; empty for a requirement that reads no upload
     */
    @NotNull
    public List<String> getReadDocumentNames()
    {
        return List.of();
    }

    /**
     * Reference text a model is shown with what it is asked, for the requirements a model reads. Read from a
     * {@code template} child, or else a {@code template.md} child, the name a Markdown file keeps when it is loaded
     * as initial content, or else the file {@code templatePath} names, which several requirements may share, such as
     * IAP's own {@code /libs/iap/extractionTemplates/studyProtocol.md}.
     *
     * @return the template file, or {@code null} if there is none
     */
    @Nullable
    protected Resource getReferenceTemplate()
    {
        final Resource template = this.resource.getChild(TEMPLATE_CHILD);
        if (template != null) {
            return template;
        }
        final Resource markdown = this.resource.getChild(TEMPLATE_CHILD + ".md");
        if (markdown != null || this.templatePath == null || this.templatePath.isBlank()) {
            return markdown;
        }
        return this.resource.getResourceResolver().getResource(this.templatePath);
    }
}
