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
import java.util.Objects;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.models.WorkflowVersion;

/**
 * A Sling Model wrapping a {@code sch:SchemaVersion} node: one version of a schema, holding the requirements a
 * submission must fulfill. A submission references the version it is filed against.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = SchemaVersion.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class SchemaVersion extends Entity
{
    /** The {@code sling:resourceType} of a {@code sch:SchemaVersion} node. */
    public static final String RESOURCE_TYPE = "sch/SchemaVersion";

    /** The lifecycle tag of the version that takes new submissions. */
    public static final String ACTIVE_TAG = "active";

    @ValueMapValue
    private String version;

    @ValueMapValue
    private String description;

    @ValueMapValue
    private String workflow;

    @ValueMapValue
    private String dossierType;

    /**
     * The version's label, such as "1.0".
     *
     * @return the label
     */
    @NotNull
    public String getVersion()
    {
        return this.version;
    }

    /**
     * What sets this version apart.
     *
     * @return the description; {@code null} if there is none
     */
    @Nullable
    public String getDescription()
    {
        return this.description;
    }

    /**
     * Whether this version takes new submissions. Activating a version retires the one that was active, so a schema
     * has at most one.
     *
     * @return {@code true} if it carries the {@code active} tag itself; {@code false} if it does not, or if the
     *         content cannot be read as {@code Taggable}
     */
    public boolean isActive()
    {
        return this.hasOwnTag(ACTIVE_TAG);
    }

    /**
     * Whether this version is closed for good, by itself or with its whole schema. Retiring a schema closes all of its
     * versions without changing them.
     *
     * @return {@code true} if this version or its schema carries the {@code retired} tag
     */
    public boolean isRetired()
    {
        final Schema schema = this.getSchema();
        return this.hasOwnTag(Schema.RETIRED_TAG) || schema != null && schema.isRetired();
    }

    /**
     * Whether submissions have been raised against this version, or may be: it was activated at some time. It does not
     * matter whether its schema is retired, since a draft of a retired schema is still a draft.
     *
     * @return {@code true} if it carries the {@code active} or the {@code retired} tag itself
     */
    public boolean isPublished()
    {
        return this.isActive() || this.hasOwnTag(Schema.RETIRED_TAG);
    }

    /**
     * Whether submissions may be raised against this version: it is {@link #isActive() active}, and neither it nor its
     * schema is {@link #isRetired() retired}.
     *
     * @return {@code true} if it takes new submissions; {@code false} for a version stored outside a schema
     */
    public boolean isOpen()
    {
        return this.isActive() && this.getSchema() != null && !this.isRetired();
    }

    private boolean hasOwnTag(final String tag)
    {
        final Taggable tags = this.as(Taggable.class);
        return tags != null && tags.hasOwnTag(tag);
    }

    /**
     * The schema this version belongs to: its parent.
     *
     * @return the schema; {@code null} if this version is stored outside one
     */
    @Nullable
    public Schema getSchema()
    {
        return this.getParent(Schema.RESOURCE_TYPE, Schema.class);
    }

    /**
     * The schema this version belongs to, for a caller that knows it is stored in one, as every live version is.
     *
     * @return the schema
     * @throws NullPointerException if this version is stored outside a schema
     */
    @NotNull
    public Schema requireSchema()
    {
        return Objects.requireNonNull(this.getSchema(), "A live schema version is stored in its schema");
    }

    /**
     * The kind of dossier the submissions filed against this version are grouped in.
     *
     * @return the dossier type; {@code null} if this version names none, so its submissions get no dossier, or if the
     *         reference names nothing this session can read
     */
    @Nullable
    public DossierType getDossierType()
    {
        return this.getReference(this.dossierType, DossierType.class);
    }

    /**
     * The workflow version that the submissions filed against this schema version go through.
     *
     * @return the workflow version; {@code null} if none is set, or if the reference names nothing this session can
     *         read
     */
    @Nullable
    public WorkflowVersion getWorkflow()
    {
        return this.getReference(this.workflow, WorkflowVersion.class);
    }

    /**
     * Every part of this version, at any depth: its requirements, and what they hold.
     *
     * @return the parts, in stored order, each before the parts it holds; empty if there are none
     */
    @NotNull
    public List<SchemaPart> getParts()
    {
        return this.getChildren(SchemaPart.RESOURCE_TYPE, SchemaPart.class).stream()
            .flatMap(SchemaPart::streamWithParts)
            .toList();
    }

    /**
     * Every requirement a submission against this version must fulfill, each read as the model of its own type.
     *
     * @return the requirements, in stored order; empty if there are none
     */
    @NotNull
    public List<Requirement> getRequirements()
    {
        return this.getChildren(Requirement.RESOURCE_TYPE, Requirement.class);
    }

    /**
     * The form requirements of this version.
     *
     * @return the form requirements, in stored order; empty if there are none
     */
    @NotNull
    public List<FormRequirement> getFormRequirements()
    {
        return this.getChildren(FormRequirement.RESOURCE_TYPE, FormRequirement.class);
    }

    /**
     * The document requirements of this version.
     *
     * @return the document requirements, in stored order; empty if there are none
     */
    @NotNull
    public List<DocumentRequirement> getDocumentRequirements()
    {
        return this.getChildren(DocumentRequirement.RESOURCE_TYPE, DocumentRequirement.class);
    }

    /**
     * The approval requirements of this version.
     *
     * @return the approval requirements, in stored order; empty if there are none
     */
    @NotNull
    public List<ApprovalRequirement> getApprovalRequirements()
    {
        return this.getChildren(ApprovalRequirement.RESOURCE_TYPE, ApprovalRequirement.class);
    }

    /**
     * One approval requirement of this version, by name. A workflow step names the approval it handles this way,
     * so one workflow serves every version that asks for it.
     *
     * @param name the requirement's node name, such as {@code reb}
     * @return the approval requirement; {@code null} if this version asks for no approval by that name
     */
    @Nullable
    public ApprovalRequirement getApprovalRequirement(@NotNull final String name)
    {
        return this.getApprovalRequirements().stream()
            .filter(requirement -> name.equals(requirement.getName()))
            .findFirst()
            .orElse(null);
    }
}
