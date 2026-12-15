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

import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.entities.models.EntityPart;

/**
 * A part of a submission that a model's runs are saved under, such as an {@link Answer} or a
 * {@link ValidationResult}. Every run is kept, but only the current one stands for the submission as it is now: the
 * newest run that read the documents as the submission holds them. There is none when that run found nothing, or
 * when no run read the newest uploads.
 *
 * @version $Id$
 * @since 0.1.0
 */
public abstract class ExtractablePart extends EntityPart
{
    /**
     * Every run, in the order they ran.
     *
     * @return the runs; empty if the model was never asked
     */
    @NotNull
    public List<Extraction> getExtractions()
    {
        return this.getChildren(Extraction.RESOURCE_TYPE, Extraction.class);
    }

    /**
     * The run that stands for the submission as it is now.
     *
     * @return the newest {@link Extraction#isFresh() fresh} run, or {@code null} when there is none or it found
     *     nothing
     */
    @Nullable
    public Extraction getCurrentExtraction()
    {
        final List<Extraction> fresh = this.getExtractions().stream().filter(Extraction::isFresh).toList();
        if (fresh.isEmpty()) {
            return null;
        }
        final Extraction newest = fresh.get(fresh.size() - 1);
        return newest.getExtractedValues().isEmpty() ? null : newest;
    }
}
