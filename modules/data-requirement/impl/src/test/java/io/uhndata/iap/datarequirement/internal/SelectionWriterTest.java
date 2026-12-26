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

import javax.jcr.version.VersionManager;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.datarequirement.models.DataRequirement;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Unit tests for {@link SelectionWriter}: where the chosen fields are stored.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SelectionWriterTest
{
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final SelectionWriter writer = new SelectionWriter();

    private SelectionFixture fixture;

    @BeforeEach
    void setUp()
    {
        this.fixture = SelectionFixture.installIn(this.context);
    }

    @Test
    void createsTheSelectionOfARequirementThatHasNone() throws Exception
    {
        this.writer.store(this.fixture.writableSubmission(), this.requirement(),
            List.of(SelectionFixture.BIRTH_DATE, SelectionFixture.GENDER));

        assertArrayEquals(new String[] { SelectionFixture.BIRTH_DATE, SelectionFixture.GENDER }, this.storedFields());
        assertEquals(this.requirement().getIdentifier(),
            this.fixture.selections().get(0).getValueMap().get("fulfills", String.class));
    }

    @Test
    void replacesTheFieldsOfTheSelectionAlreadyThere() throws Exception
    {
        this.fixture.select(SelectionFixture.BIRTH_DATE);

        this.writer.store(this.fixture.writableSubmission(), this.requirement(), List.of(SelectionFixture.GENDER));

        assertArrayEquals(new String[] { SelectionFixture.GENDER }, this.storedFields());
    }

    @Test
    void checksOutTheSubmissionBeforeStoring() throws Exception
    {
        final VersionManager versions = this.fixture.checkIn();
        Mockito.doAnswer(invocation -> {
            assertEquals(List.of(), this.fixture.selections(), "Something was stored before the checkout");
            return null;
        }).when(versions).checkout(SelectionFixture.SUBMISSION_PATH);

        this.writer.store(this.fixture.writableSubmission(), this.requirement(), List.of(SelectionFixture.GENDER));

        Mockito.verify(versions).checkout(SelectionFixture.SUBMISSION_PATH);
    }

    private DataRequirement requirement()
    {
        return this.context.resourceResolver().getResource(SelectionFixture.DATA_PATH).adaptTo(DataRequirement.class);
    }

    private String[] storedFields()
    {
        final List<Resource> selections = this.fixture.selections();
        assertEquals(1, selections.size());
        return selections.get(0).getValueMap().get("fields", String[].class);
    }
}
