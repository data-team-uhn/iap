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
package io.uhndata.iap.datarequirement.internal;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.datarequirement.models.DataRequirement;
import io.uhndata.iap.datarequirement.models.Selection;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.utils.VersioningUtils;

/**
 * Writes the selections of a submission. A selection is a child of its submission, references the data requirement it
 * answers, and holds the keys of the chosen fields. A checked-in submission is checked out before it is written to.
 * Nothing is committed.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = SelectionWriter.class)
public class SelectionWriter
{
    private static final String PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    /** The {@code REFERENCE} property naming the requirement a selection answers. */
    private static final String FULFILLS_PROPERTY = "fulfills";

    /** Where a selection records the chosen field keys. */
    private static final String FIELDS_PROPERTY = "fields";

    /**
     * Creates the empty selection of a requirement, which the submitter fills in later.
     *
     * @param submission the submission, read through the session that is writing it
     * @param requirement a requirement the submission has no selection for
     * @throws PersistenceException when it cannot be written
     */
    public void createEmpty(final Resource submission, final DataRequirement requirement)
        throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        create(submission, requirement);
    }

    /**
     * Stores the fields chosen for a requirement, in place of those chosen before. The selection is created if the
     * submission has none yet.
     *
     * @param submission the submission, read through the session that is writing it
     * @param requirement the requirement answered
     * @param keys the keys of the chosen fields, stored as given and not checked against the catalogue
     * @return the selection
     * @throws PersistenceException when it cannot be written
     */
    public Resource store(final Resource submission, final DataRequirement requirement, final List<String> keys)
        throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        final Selection existing = requirement.findSelectionIn(
            Objects.requireNonNull(submission.adaptTo(Submission.class), "Only a submission has selections"));
        final Resource selection = existing == null ? create(submission, requirement)
            : Objects.requireNonNull(submission.getResourceResolver().getResource(existing.getPath()),
                "A selection the submission lists can be read through the same session");
        Objects.requireNonNull(selection.adaptTo(ModifiableValueMap.class),
            "The session writing a submission can modify its selections")
            .put(FIELDS_PROPERTY, keys.toArray(String[]::new));
        return selection;
    }

    private static Resource create(final Resource submission, final DataRequirement requirement)
        throws PersistenceException
    {
        final Resource selection = submission.getResourceResolver().create(submission, UUID.randomUUID().toString(),
            Map.of(PRIMARY_TYPE_PROPERTY, Selection.NODE_TYPE));
        ReferenceUtils.setReference(selection, FULFILLS_PROPERTY, requirement);
        return selection;
    }
}
