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

import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Submission;

import static io.uhndata.iap.datarequirement.internal.SelectionFixture.BIRTH_DATE;
import static io.uhndata.iap.datarequirement.internal.SelectionFixture.DATA_PATH;
import static io.uhndata.iap.datarequirement.internal.SelectionFixture.DETAILS_PATH;
import static io.uhndata.iap.datarequirement.internal.SelectionFixture.GENDER;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link DataSelectionData}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DataSelectionDataTest
{
    // JCR-backed: the selection points at its requirement and its version with real REFERENCEs
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final DataSelectionData selections = new DataSelectionData();

    private SelectionFixture fixture;

    @BeforeEach
    void setUp()
    {
        this.fixture = SelectionFixture.installIn(this.context);
    }

    @Test
    void readsDataRequirementsUnderTheDataSelectionVariable()
    {
        assertEquals("dataSelection", this.selections.getVariable());
        assertTrue(this.selections.handles(requirement(DATA_PATH)));
        assertFalse(this.selections.handles(requirement(DETAILS_PATH)));
        assertEquals(List.of("fields", "catalogueVersion"), this.selections.getNames(requirement(DATA_PATH)));
    }

    @Test
    void readsTheFieldsChosenAndTheVersionTheRequirementOffers()
    {
        this.fixture.select(BIRTH_DATE, GENDER);

        assertEquals(Map.of("fields", List.of(BIRTH_DATE, GENDER), "catalogueVersion", "2026-02"), this.read());
    }

    @Test
    void readsNoFieldsBeforeAnythingIsChosen()
    {
        assertEquals(Map.of("fields", List.of(), "catalogueVersion", "2026-02"), this.read());
    }

    @Test
    void readsNoVersionWhenTheRequirementNamesNoCatalogueVersion()
    {
        // A reference to something other than a catalogue version
        this.fixture.setReference(DATA_PATH, "catalogue", DETAILS_PATH);

        assertEquals(Map.of("fields", List.of()), this.read());
    }

    private Requirement requirement(final String path)
    {
        return Objects.requireNonNull(this.context.resourceResolver().getResource(path)).adaptTo(Requirement.class);
    }

    private Map<String, Object> read()
    {
        final Submission submission = this.fixture.submission().adaptTo(Submission.class);
        return this.selections.getData(requirement(DATA_PATH), Objects.requireNonNull(submission));
    }
}
