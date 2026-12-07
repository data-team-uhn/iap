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
package io.uhndata.iap.submissions.internal.fields;

import java.util.HashMap;
import java.util.Map;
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
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.templates.testing.TestTextTemplates;

import static io.uhndata.iap.submissions.internal.CompletenessFixture.NOTE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.START_DATE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.SUBMISSION_PATH;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.TYPE;
import static io.uhndata.iap.submissions.internal.CompletenessFixture.VERSION_PATH;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Tests for {@link SubmissionFields}: a submission makes the fields its schema version declares from its own content.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SubmissionFieldsTest
{
    private static final String TITLE = "title";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final SubmissionFields fields = new SubmissionFields(new TestTextTemplates());

    @BeforeEach
    void setUp()
    {
        CompletenessFixture.setUp(this.context, Set.of());
        this.context.addModelsForClasses(AnswerOption.class);
    }

    @Test
    void refreshesSubmissions()
    {
        assertEquals(Submission.RESOURCE_TYPE, this.fields.getEntityType());
    }

    @Test
    void makesTheTitleFromTheAnswers() throws Exception
    {
        declare(Map.of(TITLE, "$answers.startDate: $!answers.note"));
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
        declare(Map.of(TITLE, "$answers.note"));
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
        declare(Map.of(TITLE, "Away from $date.format($answers.startDate, 'd MMMM yyyy')"));
        CompletenessFixture.answer(this.context, START_DATE, "2026-03-03");

        refresh();

        assertEquals("Away from 3 March 2026", titleOf());
    }

    @Test
    void removesAFieldThatComesOutEmpty() throws Exception
    {
        declare(Map.of(TITLE, "$!answers.note"));

        refresh();

        assertNull(titleOf());
    }

    @Test
    void keepsAFieldWhoseTemplateCannotBeFilledIn() throws Exception
    {
        // Strict: the unanswered question is absent, and only $! or #if read it as nothing
        declare(Map.of(TITLE, "$answers.note"));

        refresh();
        refresh();

        assertEquals("A long weekend", titleOf());
    }

    @Test
    void leavesAFieldItMayNotDerive() throws Exception
    {
        declare(Map.of("createdBy", "someone else"));

        refresh();

        assertEquals("demo-requester", read().getValueMap().get("createdBy", String.class));
    }

    @Test
    void writesNothingWhereTheFieldIsUpToDate() throws Exception
    {
        declare(Map.of(TITLE, "A long weekend"));

        refresh();

        assertEquals("A long weekend", titleOf());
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

        this.fields.refresh(orphan);

        assertEquals("Kept", this.context.resourceResolver().getResource("/Submissions/orphan").getValueMap()
            .get(TITLE, String.class));
    }

    private void declare(final Map<String, Object> templates)
    {
        final Map<String, Object> properties = new HashMap<>(templates);
        properties.put("jcr:primaryType", "sch:SubmissionFields");
        this.context.create().resource(VERSION_PATH + "/submissionFields", properties);
    }

    private void refresh() throws RepositoryException, PersistenceException
    {
        this.fields.refresh(CompletenessFixture.submission(this.context));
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
