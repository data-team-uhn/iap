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
package io.uhndata.iap.submissions.internal.parts;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import javax.jcr.Node;
import javax.jcr.Session;
import javax.jcr.version.VersionManager;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.internal.DossierFixture;
import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link AnswerWriter}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AnswerWriterTest
{
    private static final String QUESTION = DossierFixture.STUDY_VERSION + "/title";

    private static final String OTHER_QUESTION = DossierFixture.STUDY_VERSION + "/summary";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final AnswerWriter writer = new AnswerWriter();

    private DossierFixture fixture;

    private Resource submission;

    @BeforeEach
    void setUp() throws Exception
    {
        this.fixture = DossierFixture.installIn(this.context);
        this.context.addModelsForClasses(Question.class, Answer.class);
        for (final String question : List.of(QUESTION, OTHER_QUESTION)) {
            this.fixture.referenceable(question, Map.of(DossierFixture.TYPE, Question.RESOURCE_TYPE));
        }
        this.submission = new SubmissionRaiser().raise(this.fixture.resource(DossierFixture.SUBMISSIONS), "A study",
            DossierFixture.STUDY_VERSION);
        this.context.resourceResolver().commit();
    }

    @Test
    void createsAnEmptyAnswerPointingAtItsQuestion() throws Exception
    {
        this.writer.createEmpty(this.submission, this.question(QUESTION));

        assertEquals(1, this.answers().size());
        assertEquals(QUESTION, this.answers().get(0).getQuestion().getPath());
        assertNull(this.answers().get(0).getValue());
    }

    @Test
    void createsAnAnswerHoldingItsValues() throws Exception
    {
        this.writer.store(this.submission, this.question(QUESTION), "Caffeine", "Code");

        assertEquals(1, this.answers().size());
        assertEquals(List.of("Caffeine", "Code"), Arrays.asList(this.answers().get(0).getValue()));
    }

    @Test
    void fillsTheAnswerAlreadyThere() throws Exception
    {
        this.writer.createEmpty(this.submission, this.question(OTHER_QUESTION));
        this.writer.createEmpty(this.submission, this.question(QUESTION));

        this.writer.store(this.submission, this.question(QUESTION), "Caffeine");

        assertEquals(2, this.answers().size());
        assertEquals(Map.of(QUESTION, List.of("Caffeine"), OTHER_QUESTION, List.of()),
            this.submission.adaptTo(Submission.class).getAnswersByQuestion());
    }

    @Test
    void checksOutACheckedInSubmissionToWriteToIt() throws Exception
    {
        final VersionManager versions = this.checkIn();
        this.writer.store(this.submission, this.question(QUESTION), "Caffeine");
        this.context.resourceResolver().commit();
        assertTrue(versions.isCheckedOut(this.submission.getPath()));

        versions.checkin(this.submission.getPath());
        this.writer.createEmpty(this.submission, this.question(OTHER_QUESTION));
        this.context.resourceResolver().commit();
        assertTrue(versions.isCheckedOut(this.submission.getPath()));
    }

    private VersionManager checkIn() throws Exception
    {
        this.submission.adaptTo(Node.class).addMixin("mix:versionable");
        this.context.resourceResolver().commit();
        final VersionManager versions =
            this.context.resourceResolver().adaptTo(Session.class).getWorkspace().getVersionManager();
        versions.checkin(this.submission.getPath());
        return versions;
    }

    private Question question(final String path)
    {
        return this.fixture.resource(path).adaptTo(Question.class);
    }

    private List<Answer> answers()
    {
        return this.submission.adaptTo(Submission.class).getAnswers();
    }
}
