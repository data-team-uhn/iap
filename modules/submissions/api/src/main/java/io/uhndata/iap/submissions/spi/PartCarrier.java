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
package io.uhndata.iap.submissions.spi;

import java.util.List;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.submissions.models.Submission;

/**
 * Starts a follow-up's parts of one kind from the submission it follows. A part of the follow-up's schema version that
 * a {@code carriesOver} link joins to a part of the original's version begins with what the original holds there.
 *
 * <p>Every linked part is carried, whether or not it applies to the follow-up yet, since the follow-up's conditions may
 * read what is carried. What the original holds for a part it is not asked does not count there, so it is not
 * carried.</p>
 *
 * <p>Implementations are OSGi services. The {@code carryOver} service task asks every one of them. A carrier leaves
 * alone whatever the follow-up already holds. It checks the follow-up out before writing to it, and does not
 * commit.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface PartCarrier
{
    /**
     * Carries this carrier's kind of part over from a submission to its follow-up.
     *
     * @param followUp the follow-up's resource, read through the session that is writing it
     * @param original the submission it follows, read through the same session
     * @param links every part of the follow-up's schema version linked to a part of the original's, whatever its kind;
     *            a carrier passes over the parts that are not of its own
     * @throws PersistenceException when a part cannot be written
     */
    void carryOver(@NotNull Resource followUp, @NotNull Submission original, @NotNull List<PartLink> links)
        throws PersistenceException;
}
