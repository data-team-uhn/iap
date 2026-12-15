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

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.schemas.models.SectionRequirement;
import io.uhndata.iap.utils.Referenceable;

/**
 * A Sling Model wrapping a {@code sub:DocumentVersion} node: one revision of a {@link Document}, holding one uploaded
 * file and everything parsing made of it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = DocumentVersion.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class DocumentVersion extends EntityPart implements Referenceable
{
    /** The {@code sling:resourceType} of a {@code sub:DocumentVersion} node. */
    public static final String RESOURCE_TYPE = "sub/DocumentVersion";

    /** The name of the child node holding this revision's file. */
    private static final String FILE_CHILD = "file";

    /**
     * The file this revision consists of.
     *
     * @return the file; {@code null} while the upload is not stored yet
     */
    @Nullable
    public File getFile()
    {
        return this.getChild(FILE_CHILD, File.RESOURCE_TYPE, File.class);
    }

    /**
     * Where the sections its requirement expects are found in this revision. A section never looked for is not
     * listed.
     *
     * @return the sections; empty if none were looked for
     */
    @NotNull
    public List<Section> getSections()
    {
        return this.getChildren(Section.RESOURCE_TYPE, Section.class);
    }

    /**
     * Where one section is found in this revision.
     *
     * @param requirement the section requirement to look up
     * @return the section fulfilling it; {@code null} if it was never looked for
     */
    @Nullable
    public Section getSection(@NotNull final SectionRequirement requirement)
    {
        return this.getSections().stream()
            .filter(section -> {
                final SectionRequirement fulfilled = section.getFulfills();
                return fulfilled != null && fulfilled.getPath().equals(requirement.getPath());
            })
            .findFirst()
            .orElse(null);
    }

    /**
     * This revision's number, counting from 1. It is not stored: a document keeps its versions in the order they
     * were uploaded, and a revision's position is its number.
     *
     * @return the revision number, from 1; {@code 0} if this node is not under a document
     */
    public int getNumber()
    {
        final Document document = this.getParent(Document.RESOURCE_TYPE, Document.class);
        if (document == null) {
            return 0;
        }
        return document.getVersions().stream()
            .map(DocumentVersion::getPath)
            .toList()
            .indexOf(this.getPath()) + 1;
    }

    /**
     * Whether this is the newest revision of its document, the one the submission holds now.
     *
     * @return {@code true} if no newer revision has been uploaded; {@code false} also if this node is not under a
     *     document
     */
    public boolean isCurrent()
    {
        final Document document = this.getParent(Document.RESOURCE_TYPE, Document.class);
        final DocumentVersion current = document == null ? null : document.getCurrentVersion();
        return current != null && current.getPath().equals(this.getPath());
    }

    @Override
    @NotNull
    public String getIdentifier()
    {
        return this.identifier;
    }
}
