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
package io.uhndata.iap.submissions.internal.properties;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.AnswerOption;
import io.uhndata.iap.submissions.internal.CompletenessFixture;
import io.uhndata.iap.submissions.internal.fulfillers.AnswersData;
import io.uhndata.iap.submissions.internal.fulfillers.DocumentsData;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.submissions.spi.FulfillerData;
import io.uhndata.iap.templates.testing.TestTemplateVariables;
import io.uhndata.iap.templates.testing.TestTextTemplates;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.DOCTORS_NOTE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.NOTE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.START_DATE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUBMISSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link DerivedProperties}: a submission makes the properties its schema version declares from its own
 * content.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class DerivedPropertiesTest
{
    private static final String TITLE = "title";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final DerivedProperties properties = reading(new AnswersData(), new DocumentsData());

    // The schema parts whose condition does not hold, which a test may add to
    private final Set<String> hidden = new HashSet<>();

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, this.hidden);
        this.context.addModelsForClasses(AnswerOption.class);
    }

    @Test
    void handlesSubmissionsAlone()
    {
        assertTrue(this.properties.handles(this.context.resourceResolver().getResource(SUBMISSION_PATH)));
        assertFalse(this.properties.handles(this.context.resourceResolver().getResource(VERSION_PATH)));
    }

    @Test
    void makesTheTitleFromTheAnswers() throws Exception
    {
        declare(Map.of(TITLE, "$answers.details.startDate: $!answers.details.note"));
        CompletenessFixture.answer(this.context, START_DATE, "2026-03-03");
        CompletenessFixture.answer(this.context, NOTE, "Back on Monday");

        refresh();

        assertEquals("2026-03-03: Back on Monday", titleOf());
    }

    @Test
    void readsAPickedOptionByItsLabel() throws Exception
    {
        this.context.create().resource(VERSION_PATH + "/" + NOTE + "/monday", Map.of(
            TYPE, AnswerOption.RESOURCE_TYPE, "value", "monday", "label", "Back on Monday"));
        declare(Map.of(TITLE, "$answers.details.note"));
        CompletenessFixture.answer(this.context, NOTE, "monday");

        refresh();

        assertEquals("Back on Monday", titleOf());
    }

    @Test
    void readsTheSubmissionsSerialNumber() throws Exception
    {
        modifySubmission().put("serialNumber", "TO-00042");
        declare(Map.of(TITLE, "$submission.serialNumber"));

        refresh();

        assertEquals("TO-00042", titleOf());
    }

    @Test
    void formatsADateTheTemplateAsksFor() throws Exception
    {
        declare(Map.of(TITLE, "Away from $date.format($answers.details.startDate, 'd MMMM yyyy')"));
        CompletenessFixture.answer(this.context, START_DATE, "2026-03-03");

        refresh();

        assertEquals("Away from 3 March 2026", titleOf());
    }

    @Test
    void removesAPropertyThatComesOutEmpty() throws Exception
    {
        declare(Map.of(TITLE, "$!answers.details.note"));

        refresh();

        assertNull(titleOf());
    }

    @Test
    void keepsAPropertyWhoseTemplateCannotBeFilledIn() throws Exception
    {
        // Strict: the unanswered question is absent, and only $! or #if read it as nothing
        declare(Map.of(TITLE, "$answers.details.note"));

        refresh();
        refresh();

        assertEquals("A long weekend", titleOf());
    }

    @Test
    void leavesAPropertyItMayNotDerive() throws Exception
    {
        declare(Map.of("createdBy", "someone else"));

        refresh();

        assertEquals("demo-requester", read().getValueMap().get("createdBy", String.class));
    }

    @Test
    void writesNothingWhereThePropertyIsUpToDate() throws Exception
    {
        // A property that holds no text holds no template
        declare(Map.of(TITLE, "A long weekend", "draft", Boolean.TRUE));

        refresh();

        assertEquals("A long weekend", titleOf());
    }

    @Test
    void readsEachDocumentFulfillingARequirement() throws Exception
    {
        declare(Map.of(TITLE, "#foreach($document in $documents.doctorsNote)$document.title#end"));
        Objects.requireNonNull(CompletenessFixture.document(this.context, DOCTORS_NOTE, true)
            .adaptTo(ModifiableValueMap.class)).put(TITLE, "Clinic letter");

        refresh();

        assertEquals("Clinic letter", titleOf());
    }

    @Test
    void readsNothingOfARequirementThatDoesNotApply() throws Exception
    {
        this.hidden.add("details");
        declare(Map.of(TITLE, "#if($answers.details)answered#{else}not asked#end"));
        CompletenessFixture.answer(this.context, START_DATE, "2026-03-03");

        refresh();

        assertEquals("not asked", titleOf());
    }

    @Test
    void readsNothingOfARequirementNoFulfillerReads() throws Exception
    {
        // Read by no fulfiller, so filed under no variable, not even the one there is
        declare(Map.of(TITLE, "#if($answers.doctorsNote)read#{else}unread#end"));
        CompletenessFixture.document(this.context, DOCTORS_NOTE, true);

        reading(new AnswersData()).refresh(CompletenessFixture.submission(this.context));

        assertEquals("unread", titleOf());
    }

    @Test
    void leavesASubmissionWhoseVersionDeclaresNothing() throws Exception
    {
        refresh();

        assertEquals("A long weekend", titleOf());
    }

    @Test
    void leavesASubmissionWhoseVersionCannotBeRead() throws PersistenceException
    {
        final Resource orphan = this.context.create().resource("/Submissions/orphan",
            Map.of(TYPE, Submission.RESOURCE_TYPE, TITLE, "Kept"));

        this.properties.refresh(orphan);

        assertEquals("Kept", this.context.resourceResolver().getResource("/Submissions/orphan").getValueMap()
            .get(TITLE, String.class));
    }

    private static DerivedProperties reading(final FulfillerData... fulfillers)
    {
        return new DerivedProperties(new TestTextTemplates(),
            new TestTemplateVariables(new SubmissionVariables(List.of(fulfillers))));
    }

    private void declare(final Map<String, Object> templates)
    {
        final Map<String, Object> node = new HashMap<>(templates);
        node.put("jcr:primaryType", "sch:PropertyTemplates");
        this.context.create().resource(VERSION_PATH + "/sch:propertyTemplates", node);
    }

    private void refresh() throws RepositoryException, PersistenceException
    {
        this.properties.refresh(CompletenessFixture.submission(this.context));
    }

    private ModifiableValueMap modifySubmission()
    {
        return read().adaptTo(ModifiableValueMap.class);
    }

    private Resource read()
    {
        return this.context.resourceResolver().getResource(SUBMISSION_PATH);
    }

    private String titleOf()
    {
        return read().getValueMap().get(TITLE, String.class);
    }
}
