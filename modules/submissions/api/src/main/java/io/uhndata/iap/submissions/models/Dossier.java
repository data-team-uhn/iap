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

import java.util.Calendar;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.schemas.models.DossierType;

/**
 * A Sling Model wrapping a {@code sub:Dossier} node: a group of related submissions, such as a study and its
 * renewals and amendments.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = Dossier.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class Dossier extends Entity
{
    /** The {@code sling:resourceType} of a {@code sub:Dossier} node. */
    public static final String RESOURCE_TYPE = "sub/Dossier";

    /** The property of a submission naming the dossier it belongs to. */
    private static final String DOSSIER_PROPERTY = "dossier";

    @ValueMapValue
    private String dossierType;

    /**
     * The kind of dossier this is, which says what it is called, such as "Study".
     *
     * @return the dossier type; {@code null} if it names none, or if the reference names nothing this session can read
     */
    @Nullable
    public DossierType getDossierType()
    {
        return this.getReference(this.dossierType, DossierType.class);
    }

    /**
     * The submissions that belong to this dossier, as last saved. Each names the dossier, and the dossier stores
     * nothing about them. A deleted submission keeps its reference in the archive, and is left out.
     *
     * @return the submissions this session can read, oldest first, and by path among those created together; empty
     *         if there are none
     */
    @NotNull
    public List<Submission> getSubmissions()
    {
        return this.getReferrers(DOSSIER_PROPERTY, Submission.class).stream()
            .filter(submission -> submission.getPath().startsWith(SubmissionsHomepage.HOMEPAGE_PATH + "/"))
            .sorted(Comparator.comparing(Submission::getCreated, Comparator.nullsFirst(Calendar::compareTo))
                .thenComparing(Submission::getPath))
            .collect(Collectors.toList());
    }
}
