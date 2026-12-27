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

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.datarequirement.models.Catalogue;
import io.uhndata.iap.datarequirement.models.DataRequirement;
import io.uhndata.iap.datarequirement.models.Selection;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.PartLink;

import static io.uhndata.iap.datarequirement.internal.SelectionFixture.BIRTH_DATE;
import static io.uhndata.iap.datarequirement.internal.SelectionFixture.GENDER;
import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Unit tests for {@link SelectionCarrier}. The fixture's submission is the follow-up; the original answers a schema
 * of its own, which asks for data from the same version of the catalogue.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SelectionCarrierTest
{
    private static final String TYPE = "sling:resourceType";

    private static final String SOURCE = "wantedData";

    private static final String SOURCE_PATH = "/Schemas/original/v1/" + SOURCE;

    private static final String ORIGINAL_PATH = "/Submissions/original";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final ErrorLoggerService problems = Mockito.mock(ErrorLoggerService.class);

    private SelectionFixture fixture;

    private SelectionCarrier carrier;

    @BeforeEach
    void setUp()
    {
        ErrorLogger.setService(this.problems);
        this.fixture = SelectionFixture.installIn(this.context);
        this.context.registerInjectActivateService(SelectionWriter.class);
        this.carrier = this.context.registerInjectActivateService(SelectionCarrier.class);
        this.context.create().resource("/Schemas/original/v1", TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource(SOURCE_PATH, TYPE, DataRequirement.RESOURCE_TYPE, "sling:resourceSuperType",
            "sch/Requirement");
        this.fixture.identify(SOURCE_PATH);
        this.fixture.setReference(SOURCE_PATH, "catalogue", SelectionFixture.V1);
        this.context.create().resource(ORIGINAL_PATH, TYPE, Submission.RESOURCE_TYPE);
        this.fixture.setReference(ORIGINAL_PATH, "schemaVersion", "/Schemas/original/v1");
    }

    @AfterEach
    void stopRecordingProblems()
    {
        ErrorLogger.unsetService(this.problems);
    }

    @Test
    void carriesTheFieldsChosenForALinkedRequirement() throws Exception
    {
        this.chooseInTheOriginal(BIRTH_DATE, GENDER);

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(List.of(BIRTH_DATE, GENDER)), this.carried());
    }

    @Test
    void carriesAFieldANewerVersionOfTheCatalogueNoLongerOffers() throws Exception
    {
        this.fixture.addVersion(SelectionFixture.V2, "2026-08", "gender");
        this.fixture.setReference(SelectionFixture.DATA_PATH, "catalogue", SelectionFixture.V2);
        this.chooseInTheOriginal(BIRTH_DATE, GENDER);

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(List.of(BIRTH_DATE, GENDER)), this.carried());
    }

    @Test
    void carriesASelectionToARequirementThatDoesNotApplyYet() throws Exception
    {
        this.fixture.hide(SelectionFixture.DATA);
        this.chooseInTheOriginal(BIRTH_DATE);

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(List.of(BIRTH_DATE)), this.carried());
    }

    @Test
    void carriesNothingFromARequirementTheOriginalIsNotAsked() throws Exception
    {
        this.chooseInTheOriginal(BIRTH_DATE);
        this.fixture.hide(SOURCE);

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(), this.carried());
    }

    @Test
    void carriesNothingWhereTheOriginalHasNoSelection() throws Exception
    {
        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(), this.carried());
    }

    @Test
    void carriesNothingWhereTheOriginalChoseNothing() throws Exception
    {
        this.chooseInTheOriginal();

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(), this.carried());
    }

    @Test
    void fillsAnEmptySelectionTheFollowUpAlreadyHas() throws Exception
    {
        this.fixture.select();
        this.chooseInTheOriginal(BIRTH_DATE);

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(List.of(BIRTH_DATE)), this.carried());
    }

    @Test
    void keepsTheFieldsTheFollowUpAlreadyHas() throws Exception
    {
        this.fixture.select(GENDER);
        this.chooseInTheOriginal(BIRTH_DATE);

        this.carryOver(SOURCE_PATH);

        assertEquals(List.of(List.of(GENDER)), this.carried());
    }

    @Test
    void recordsALinkBetweenRequirementsOnDifferentCatalogues() throws Exception
    {
        this.context.create().resource("/Catalogues/imaging", TYPE, Catalogue.RESOURCE_TYPE);
        this.fixture.addVersion("/Catalogues/imaging/v1", "2026-01", "birthDate");
        this.fixture.setReference(SOURCE_PATH, "catalogue", "/Catalogues/imaging/v1");
        this.chooseInTheOriginal(BIRTH_DATE);

        this.carryOver(SOURCE_PATH);

        this.assertRecordedAndNothingCarried();
    }

    @Test
    void recordsALinkToAPartThatIsNoDataRequirement() throws Exception
    {
        this.carryOver(SelectionFixture.DETAILS_PATH);

        this.assertRecordedAndNothingCarried();
    }

    @Test
    void recordsALinkBetweenRequirementsThatNameNoCatalogue() throws Exception
    {
        this.fixture.setReference(SelectionFixture.DATA_PATH, "catalogue", SelectionFixture.DETAILS_PATH);
        this.fixture.setReference(SOURCE_PATH, "catalogue", SelectionFixture.DETAILS_PATH);
        this.chooseInTheOriginal(BIRTH_DATE);

        this.carryOver(SOURCE_PATH);

        this.assertRecordedAndNothingCarried();
    }

    @Test
    void leavesLinksOnOtherKindsOfPartToTheirCarriers() throws Exception
    {
        this.carrier.carryOver(this.fixture.writableSubmission(), this.original(),
            List.of(new PartLink(this.part(SelectionFixture.DETAILS_PATH), this.part(SOURCE_PATH))));

        Mockito.verifyNoInteractions(this.problems);
        assertEquals(List.of(), this.carried());
    }

    /** Carries over along one link, from the follow-up's data requirement to the given part. */
    private void carryOver(final String source) throws Exception
    {
        this.carrier.carryOver(this.fixture.writableSubmission(), this.original(),
            List.of(new PartLink(this.part(SelectionFixture.DATA_PATH), this.part(source))));
    }

    private void chooseInTheOriginal(final String... fields)
    {
        final String path = ORIGINAL_PATH + "/selection";
        this.context.create().resource(path, Map.of(TYPE, Selection.RESOURCE_TYPE, "fields", fields));
        this.fixture.setReference(path, "fulfills", SOURCE_PATH);
    }

    /** The fields of each selection the follow-up holds. */
    private List<List<String>> carried()
    {
        return this.fixture.selections().stream()
            .map(selection -> Arrays.asList(selection.getValueMap().get("fields", new String[0])))
            .toList();
    }

    private void assertRecordedAndNothingCarried()
    {
        Mockito.verify(this.problems).logProblem(Mockito.anyString(), Mockito.argThat(
            logged -> logged != null && SelectionFixture.DATA_PATH.equals(logged.getSubject())));
        assertEquals(List.of(), this.carried());
    }

    private Submission original()
    {
        return this.context.resourceResolver().getResource(ORIGINAL_PATH).adaptTo(Submission.class);
    }

    private Content part(final String path)
    {
        return this.context.resourceResolver().getResource(path).adaptTo(Content.class);
    }
}
