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
package io.uhndata.iap.submissions.models;

import java.util.List;
import java.util.Optional;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.SectionRequirement;
import io.uhndata.iap.utils.Referenceable;

/**
 * A Sling Model wrapping a {@code sub:Document} node: a document of the submission, such as the signed patient
 * consent. It is empty until something is uploaded into it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = Document.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class Document extends EntityPart implements Referenceable
{
    /** The {@code sling:resourceType} of a {@code sub:Document} node. */
    public static final String RESOURCE_TYPE = "sub/Document";

    @ValueMapValue
    private String title;

    @ValueMapValue
    private String description;

    @ValueMapValue
    private String fulfills;

    /**
     * The document's name, as people read it.
     *
     * @return the title; {@code null} if none is set
     */
    @Nullable
    public String getTitle()
    {
        return this.title;
    }

    /**
     * What this document contains.
     *
     * @return the description; {@code null} if none is set
     */
    @Nullable
    public String getDescription()
    {
        return this.description;
    }

    /**
     * The requirement this document fulfills, usually a {@code DocumentRequirement}.
     *
     * @return the requirement; {@code null} if none is set, or this session cannot resolve it
     */
    @Nullable
    public Requirement getFulfills()
    {
        return this.getReference(this.fulfills, Requirement.class);
    }

    /**
     * Whether this document fulfills the given requirement. Requirements are compared by path.
     *
     * @param requirement the requirement to compare with
     * @return {@code true} if this document says it fulfills that requirement
     */
    public boolean isFulfilling(@NotNull final Requirement requirement)
    {
        final Requirement fulfilled = this.getFulfills();
        return fulfilled != null && requirement.getPath().equals(fulfilled.getPath());
    }

    /**
     * The revisions of this document, oldest first. Uploading a replacement adds a revision, so this is the
     * document's whole history.
     *
     * @return the revisions; empty if nothing has been uploaded yet
     */
    @NotNull
    public List<DocumentVersion> getVersions()
    {
        return this.getChildren(DocumentVersion.RESOURCE_TYPE, DocumentVersion.class);
    }

    /**
     * The current revision of this document, which is the newest one.
     *
     * @return the newest revision; {@code null} if nothing has been uploaded yet
     */
    @Nullable
    public DocumentVersion getCurrentVersion()
    {
        final List<DocumentVersion> versions = this.getVersions();
        return versions.isEmpty() ? null : versions.get(versions.size() - 1);
    }

    /**
     * The file in the current revision of this document, exactly as it was uploaded.
     *
     * @return the {@code nt:file} resource; {@code null} if nothing has been uploaded yet, or the upload is not stored
     */
    @Nullable
    public Resource getCurrentFile()
    {
        return Optional.ofNullable(this.getCurrentVersion())
            .map(DocumentVersion::getFile)
            .map(File::getUploadedFile)
            .orElse(null);
    }

    /**
     * Whether anything has been uploaded into this document. An empty one stands for a requirement nobody has
     * answered yet.
     *
     * @return {@code true} once it has a version, which holds an upload
     */
    public boolean isAttached()
    {
        return !this.getVersions().isEmpty();
    }

    @Override
    @NotNull
    public String getIdentifier()
    {
        return this.identifier;
    }

    /**
     * Where one section is found in the current revision of this document.
     *
     * @param requirement the section requirement to look up
     * @return the section fulfilling it; {@code null} if nothing was uploaded, or the section was never looked for
     */
    @Nullable
    public Section getSection(@NotNull final SectionRequirement requirement)
    {
        final DocumentVersion current = this.getCurrentVersion();
        return current == null ? null : current.getSection(requirement);
    }
}
