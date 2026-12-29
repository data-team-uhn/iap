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

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.utils.Referenceable;

/**
 * A Sling Model wrapping a {@code sch:Validation} node: a check a model makes on the requirement it belongs to, such
 * as whether a document requirement's upload is a research proposal. It is not a requirement: nobody fulfills it,
 * and the submitter never answers it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, adapters = { Validation.class, SchemaPart.class },
    resourceType = Validation.RESOURCE_TYPE, defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class Validation extends SchemaPart implements Referenceable
{
    /** The {@code sling:resourceType} of a {@code sch:Validation} node. */
    public static final String RESOURCE_TYPE = "sch/Validation";

    /** How sure the model's answer must be to count, when the validation does not say. */
    public static final double DEFAULT_CONFIDENCE_THRESHOLD = 0.7;

    private static final String REFERENCE_CHILD = "reference";

    private static final String FILE_TYPE = "nt:file";

    @ValueMapValue
    private String label;

    @ValueMapValue
    private String prompt;

    @ValueMapValue
    private Double confidenceThreshold;

    /**
     * The check's short name, such as "Is this a research proposal?".
     *
     * @return the label
     */
    @NotNull
    public String getLabel()
    {
        return this.label;
    }

    /**
     * What the model is asked to decide, and how to tell.
     *
     * @return the prompt
     */
    @NotNull
    public String getPrompt()
    {
        return this.prompt;
    }

    /**
     * How sure the model's answer must be to count.
     *
     * @return the threshold, from 0 to 1; {@link #DEFAULT_CONFIDENCE_THRESHOLD} when the validation sets none
     */
    public double getConfidenceThreshold()
    {
        return this.confidenceThreshold == null ? DEFAULT_CONFIDENCE_THRESHOLD : this.confidenceThreshold;
    }

    /**
     * Domain knowledge the model judges against, such as the typical structure of a research protocol. Read from a
     * {@code reference} file, or else a {@code reference.md} file, the name a Markdown file keeps when it is loaded
     * as initial content.
     *
     * @return the file; {@code null} if there is none
     */
    @Nullable
    public Resource getReference()
    {
        final Resource reference = findFile(REFERENCE_CHILD);
        return reference != null ? reference : findFile(REFERENCE_CHILD + ".md");
    }

    /**
     * The requirement this validation checks.
     *
     * @return the requirement holding it
     */
    @NotNull
    public Requirement getRequirement()
    {
        return Objects.requireNonNull(this.getParent(Requirement.RESOURCE_TYPE, Requirement.class),
            "A validation belongs to a requirement");
    }

    @Override
    @NotNull
    public String getIdentifier()
    {
        return this.identifier;
    }

    private Resource findFile(final String name)
    {
        final Resource child = this.resource.getChild(name);
        return child != null && FILE_TYPE.equals(child.getValueMap().get("jcr:primaryType", String.class))
            ? child : null;
    }
}
