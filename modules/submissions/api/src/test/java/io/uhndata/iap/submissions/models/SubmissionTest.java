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
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.conditions.models.Conditionable;
import io.uhndata.iap.conditions.models.SingleCondition;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.schemas.models.ApprovalRequirement;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.FormItem;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.schemas.models.ValidationRequirement;
import io.uhndata.iap.tags.testing.PropertyTagging;
import io.uhndata.iap.workflows.models.TaskInstance;
import io.uhndata.iap.workflows.models.WorkflowInstance;
import io.uhndata.iap.workflows.models.WorkflowInstances;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link Submission}, including the properties it inherits from
 * {@link io.uhndata.iap.entities.models.Entity}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class SubmissionTest
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private static final String SLING_RESOURCE_SUPER_TYPE = "sling:resourceSuperType";

    private static final String BINDING = "binding";

    private static final String SUBMISSION_PATH = "/Submissions/submission";

    private static final String SCHEMA_VERSION_ID = "schema-version-uuid";

    private static final String QUESTION_1_ID = "q1-uuid";

    private static final String QUESTION_1_PATH = "/Schemas/schema/1.0/form/section/q1";

    private static final String QUESTION_2_PATH = "/Schemas/schema/1.0/form/q2";

    private static final String QUESTION_2_ID = "q2-uuid";

    private static final String CONSENT_ID = "consent-uuid";

    private static final String REB_ID = "reb-uuid";

    private final SlingContext context = new SlingContext();

    private Calendar created;

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, Entity.class, Submission.class, Answer.class,
            Document.class, Review.class, Discussion.class, Comment.class, SchemaVersion.class, FormRequirement.class,
            DocumentRequirement.class, ApprovalRequirement.class, Section.class, Question.class,
            SingleCondition.class, WorkflowInstance.class, WorkflowInstances.class, Schema.class, Validation.class,
            ValidationRequirement.class, TaskInstance.class);
        this.created = Calendar.getInstance();
        this.created.set(2026, Calendar.APRIL, 5, 16, 20, 0);
    }

    /**
     * Creates a schema version with a {@code FormRequirement}, a {@code DocumentRequirement} and an
     * {@code ApprovalRequirement}. The form holds one question in a section and one directly. A mocked JCR session
     * resolves each of their identifiers, and the version's, to its resource.
     */
    private void createSchemaVersionWithRequirements()
        throws RepositoryException
    {
        // The CND sets sling:resourceSuperType, and sling-mock does not read the CND
        this.context.create().resource("/Schemas/schema/1.0", SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/form", Map.of(
            SLING_RESOURCE_TYPE, FormRequirement.RESOURCE_TYPE, "sling:resourceSuperType", Requirement.RESOURCE_TYPE,
            "label", "Application form"));
        this.context.create().resource("/Schemas/schema/1.0/form/section", Map.of(
            SLING_RESOURCE_TYPE, Section.RESOURCE_TYPE, "sling:resourceSuperType", FormItem.RESOURCE_TYPE,
            "title", "Section"));
        this.context.create().resource("/Schemas/schema/1.0/form/section/q1", Map.of(
            SLING_RESOURCE_TYPE, Question.RESOURCE_TYPE, "sling:resourceSuperType", FormItem.RESOURCE_TYPE,
            "minAnswers", 1L,
            "text", "Q1"));
        this.context.create().resource("/Schemas/schema/1.0/form/q2", Map.of(
            SLING_RESOURCE_TYPE, Question.RESOURCE_TYPE, "sling:resourceSuperType", FormItem.RESOURCE_TYPE,
            "minAnswers", 1L,
            "text", "Q2"));
        this.context.create().resource("/Schemas/schema/1.0/consent", Map.of(
            SLING_RESOURCE_TYPE, DocumentRequirement.RESOURCE_TYPE, "sling:resourceSuperType",
            Requirement.RESOURCE_TYPE, "label", "Consent"));
        this.context.create().resource("/Schemas/schema/1.0/reb", Map.of(
            SLING_RESOURCE_TYPE, ApprovalRequirement.RESOURCE_TYPE, "sling:resourceSuperType",
            Requirement.RESOURCE_TYPE, "label", "REB approval"));

        final Session session = Mockito.mock(Session.class);
        this.mockNode(session, SCHEMA_VERSION_ID, "/Schemas/schema/1.0");
        this.mockNode(session, QUESTION_1_ID, "/Schemas/schema/1.0/form/section/q1");
        this.mockNode(session, QUESTION_2_ID, "/Schemas/schema/1.0/form/q2");
        this.mockNode(session, CONSENT_ID, "/Schemas/schema/1.0/consent");
        this.mockNode(session, REB_ID, "/Schemas/schema/1.0/reb");
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
    }

    private void mockNode(final Session session, final String identifier, final String path)
        throws RepositoryException
    {
        final Node node = Mockito.mock(Node.class);
        Mockito.when(node.getPath()).thenReturn(path);
        Mockito.when(session.getNodeByIdentifier(identifier)).thenReturn(node);
    }

    private void registerConditionEvaluator()
    {
        // Only items without a condition apply, so a test hides an item by giving it a condition
        final ConditionEvaluator conditions = Mockito.mock(ConditionEvaluator.class);
        Mockito.when(conditions.applies(Mockito.any(), Mockito.any()))
            .thenAnswer(call -> call.<Conditionable>getArgument(0).getCondition() == null);
        this.context.registerService(ConditionEvaluator.class, conditions);
    }

    private Submission createBareSubmission()
    {
        return this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID))
            .adaptTo(Submission.class);
    }

    @Test
    void adaptsResourceToModel()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        assertNotNull(resource.adaptTo(Submission.class));
    }

    @Test
    void exposesSubmissionProperties()
        throws RepositoryException
    {
        this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0");
        final Node targetNode = Mockito.mock(Node.class);
        Mockito.when(targetNode.getPath()).thenReturn("/Schemas/schema/1.0");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier("2b7de6a1-3c4d-4e5f-8a9b-fedcba098765")).thenReturn(targetNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);

        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE,
            "title", "Effects of caffeine on code quality",
            "serialNumber", "IA-00042",
            "schemaVersion", "2b7de6a1-3c4d-4e5f-8a9b-fedcba098765",
            "tags", new String[] { "in-review" }));
        final Submission submission = resource.adaptTo(Submission.class);

        assertEquals("Effects of caffeine on code quality", submission.getTitle());
        assertEquals("IA-00042", submission.getSerialNumber());
        assertEquals("1.0", submission.getSchemaVersion().getVersion());
    }

    @Test
    void inheritsEntityAndContentProperties()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE,
            "jcr:uuid", "9c8b7a65-4d3e-2f10-b1a2-0123456789ab",
            "jcr:created", this.created,
            "jcr:createdBy", "bob"));
        final Submission submission = resource.adaptTo(Submission.class);

        assertEquals(SUBMISSION_PATH, submission.getPath());
        assertEquals("submission", submission.getName());
        assertEquals("sub/Submission", submission.getType());
        assertEquals("9c8b7a65-4d3e-2f10-b1a2-0123456789ab", submission.getIdentifier());
        assertEquals(this.created, submission.getCreated());
        assertEquals("bob", submission.getCreatedBy());
    }

    @Test
    void adaptsToParentModels()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE,
            "jcr:uuid", "9c8b7a65-4d3e-2f10-b1a2-0123456789ab"));

        final Entity entity = resource.adaptTo(Entity.class);
        assertNotNull(entity);
        assertEquals(Entity.class, entity.getClass());
        assertEquals("9c8b7a65-4d3e-2f10-b1a2-0123456789ab", entity.getIdentifier());

        final Content content = resource.adaptTo(Content.class);
        assertNotNull(content);
        assertEquals(Content.class, content.getClass());
        assertEquals("sub/Submission", content.getType());
    }

    @Test
    void toleratesMissingOptionalProperties()
    {
        final Resource resource = this.context.create().resource("/Submissions/bare",
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        final Submission submission = resource.adaptTo(Submission.class);

        assertNotNull(submission);
        assertNull(submission.getTitle());
        assertNull(submission.getSerialNumber());
        // The schema version is part of the model's contract, so a missing one fails
        assertThrows(NullPointerException.class, submission::getSchemaVersion);
    }

    @Test
    void listsAnswersDocumentsAndReviews()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/a1", SLING_RESOURCE_TYPE, "sub/Answer");
        this.context.create().resource("/Submissions/submission/d1", SLING_RESOURCE_TYPE, "sub/Document");
        this.context.create().resource("/Submissions/submission/r1", SLING_RESOURCE_TYPE, "sub/Review");
        final Submission submission = resource.adaptTo(Submission.class);

        assertEquals(1, submission.getAnswers().size());
        assertEquals("a1", submission.getAnswers().get(0).getName());
        assertEquals(1, submission.getDocuments().size());
        assertEquals("d1", submission.getDocuments().get(0).getName());
        assertEquals(1, submission.getReviews().size());
        assertEquals("r1", submission.getReviews().get(0).getName());
    }

    @Test
    void listsNoChildrenWhenNoneExist()
    {
        final Resource resource = this.context.create().resource("/Submissions/empty",
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        final Submission submission = resource.adaptTo(Submission.class);

        assertTrue(submission.getAnswers().isEmpty());
        assertTrue(submission.getDocuments().isEmpty());
        assertTrue(submission.getReviews().isEmpty());
    }

    @Test
    void isBeingReadOnlyWhileAReadingRuns()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, Submission.EXTRACTION_STATUS_PROPERTY, "running");

        assertTrue(resource.adaptTo(Submission.class).isBeingRead());
        resource.adaptTo(ModifiableValueMap.class).put(Submission.EXTRACTION_STATUS_PROPERTY, "done");
        assertFalse(resource.adaptTo(Submission.class).isBeingRead());
    }

    @Test
    void reportsApprovedWhenTaggedApproved()
    {
        PropertyTagging.installIn(this.context);
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "approved" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertTrue(submission.isApproved());
    }

    @Test
    void reportsApprovedWhenApprovedIsAmongOtherTags()
    {
        // The lifecycle tag shares the multivalued property with unrelated markers
        PropertyTagging.installIn(this.context);
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags",
            new String[] { "sensitive", "approved", "external" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertTrue(submission.isApproved());
    }

    @Test
    void reportsNotApprovedWithoutTheTagsService()
    {
        // Nothing registers the Taggable view here, as in a repository without the tags bundle. A lifecycle state
        // that cannot be read is not an approval.
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "approved" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertFalse(submission.isApproved());
    }

    @Test
    void reportsNotApprovedForOtherTags()
    {
        PropertyTagging.installIn(this.context);
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "in-review" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertFalse(submission.isApproved());
    }

    @Test
    void reportsDraftWhenTaggedDraft()
    {
        PropertyTagging.installIn(this.context);
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "draft" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertTrue(submission.isDraft());
    }

    @Test
    void reportsNotDraftForOtherTags()
    {
        PropertyTagging.installIn(this.context);
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "in-review" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertFalse(submission.isDraft());
    }

    @Test
    void reportsNotDraftWithoutTheTagsService()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "draft" });
        final Submission submission = resource.adaptTo(Submission.class);

        assertFalse(submission.isDraft());
    }

    @Test
    void isOpenToChangesAsADraft()
    {
        assertTrue(taggedSubmission("draft").isOpenToChanges());
    }

    @Test
    void isOpenToChangesWhileBackForChanges()
    {
        assertTrue(taggedSubmission("changes-requested").isOpenToChanges());
    }

    @Test
    void isClosedToChangesOnceInReview()
    {
        assertFalse(taggedSubmission("in-review").isOpenToChanges());
    }

    @Test
    void isClosedToChangesWithoutTheTagsService()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "tags", new String[] { "draft" });

        assertFalse(resource.adaptTo(Submission.class).isOpenToChanges());
    }

    // A submission carrying the given tags itself, its tags read through the tags service
    private Submission taggedSubmission(final String... tags)
    {
        PropertyTagging.installIn(this.context);
        return this.context.create().resource(SUBMISSION_PATH, SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE,
            "tags", tags).adaptTo(Submission.class);
    }

    @Test
    void aggregatesUnresolvedCommentsAcrossAllFeedbackAndSeparatelyAcrossBindingFeedback()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/r1", Map.of(SLING_RESOURCE_TYPE, Review.RESOURCE_TYPE,
            SLING_RESOURCE_SUPER_TYPE, Feedback.RESOURCE_TYPE, BINDING, true));
        this.context.create().resource("/Submissions/submission/r1/c1", Map.of(
            SLING_RESOURCE_TYPE, Comment.RESOURCE_TYPE, "text", "From r1", "author", "reviewer1",
            "resolved", false));
        // A discussion binds nothing, so its comments hold no decision up
        this.context.create().resource("/Submissions/submission/r2", Map.of(
            SLING_RESOURCE_TYPE, Discussion.RESOURCE_TYPE, SLING_RESOURCE_SUPER_TYPE, Feedback.RESOURCE_TYPE));
        this.context.create().resource("/Submissions/submission/r2/c2", Map.of(
            SLING_RESOURCE_TYPE, Comment.RESOURCE_TYPE, "text", "From r2", "author", "reviewer2",
            "resolved", false));
        this.context.create().resource("/Submissions/submission/r2/c3", Map.of(
            SLING_RESOURCE_TYPE, Comment.RESOURCE_TYPE, "text", "Resolved", "author", "reviewer2",
            "resolved", true));
        // Not feedback at all, so not read as such
        this.context.create().resource("/Submissions/submission/a1", SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE);
        final Submission submission = resource.adaptTo(Submission.class);

        assertEquals(2, submission.getFeedback().size());
        assertEquals(List.of("From r1", "From r2"),
            submission.getUnresolvedComments().stream().map(Comment::getText).collect(Collectors.toList()));
        assertEquals(List.of("From r1"),
            submission.getUnresolvedBindingComments().stream().map(Comment::getText).collect(Collectors.toList()));
    }

    @Test
    void takesEverythingToApplyWithoutTheConditionService()
    {
        final Submission submission = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE).adaptTo(Submission.class);

        assertTrue(submission.isApplicable(Mockito.mock(Conditionable.class)));
    }

    @Test
    void asksTheConditionServiceWhetherSomethingApplies()
    {
        // Registered before the submission is adapted, since the model keeps the service it was given
        final ConditionEvaluator conditions = Mockito.mock(ConditionEvaluator.class);
        this.context.registerService(ConditionEvaluator.class, conditions);
        final Submission submission = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE).adaptTo(Submission.class);
        final Conditionable asked = Mockito.mock(Conditionable.class);

        assertFalse(submission.isApplicable(asked));
        Mockito.when(conditions.applies(asked, submission)).thenReturn(true);
        assertTrue(submission.isApplicable(asked));
    }

    @Test
    void indexesTheAnswersByTheQuestionTheyAnswer()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID));
        this.context.create().resource("/Submissions/submission/a1", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_1_ID, "value",
            new String[]{ "yes" }));
        // No value at all, which the node type permits
        this.context.create().resource("/Submissions/submission/a2", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_2_ID));
        // Answers no question
        this.context.create().resource("/Submissions/submission/a3", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE));

        final Map<String, List<String>> answers =
            Objects.requireNonNull(resource.adaptTo(Submission.class)).getAnswersByQuestion();

        assertEquals(2, answers.size());
        assertEquals(List.of("yes"), answers.get(QUESTION_1_PATH));
        assertEquals(List.of(), answers.get(QUESTION_2_PATH));
    }

    @Test
    void exposesTheSchemaItAnswersAsWellAsTheVersion()
        throws RepositoryException
    {
        this.context.create().resource("/Schemas/schema",
            SLING_RESOURCE_TYPE, Schema.RESOURCE_TYPE, "title", "A schema");
        this.context.create().resource("/Schemas/schema/1.0",
            SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE, "version", "1.0");
        final Session session = Mockito.mock(Session.class);
        this.mockNode(session, SCHEMA_VERSION_ID, "/Schemas/schema/1.0");
        this.mockNode(session, "schema-uuid", "/Schemas/schema");
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE,
            "schemaVersion", SCHEMA_VERSION_ID,
            "schema", "schema-uuid"));

        final Submission submission = Objects.requireNonNull(resource.adaptTo(Submission.class));

        assertEquals("A schema", submission.getSchema().getTitle());
        assertEquals("1.0", submission.getSchemaVersion().getVersion());
    }

    @Test
    void reportsABlankAnswerAsStored()
        throws RepositoryException
    {
        PropertyTagging.installIn(this.context);
        this.createSchemaVersionWithRequirements();
        final Submission submission = this.createFulfilledExceptQ2(new String[]{ "   " });

        // The index reports what is stored, since that is what a form shows
        assertEquals(List.of("   "), submission.getAnswersByQuestion().get(QUESTION_2_PATH));
    }

    @Test
    void letsTheAnsweredOneWinWhenTwoAnswersAreForTheSameQuestion()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID));
        this.context.create().resource("/Submissions/submission/a1", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_1_ID, "value", new String[0]));
        this.context.create().resource("/Submissions/submission/a2", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_1_ID, "value",
            new String[]{ "yes" }));

        assertEquals(List.of("yes"),
            Objects.requireNonNull(resource.adaptTo(Submission.class)).getAnswersByQuestion().get(QUESTION_1_PATH));
    }

    @Test
    void asksEvenTheQuestionsWhoseConditionDoesNotHoldYet()
        throws RepositoryException
    {
        // A question hangs on an earlier answer that is still empty; asked at once, it shows its suggestion later
        this.registerConditionEvaluator();
        this.createSchemaVersionWithRequirements();
        this.context.create().resource("/Schemas/schema/1.0/form/q2/cond:condition", Map.of(
            SLING_RESOURCE_TYPE, SingleCondition.RESOURCE_TYPE, "comparator", "equals"));
        final Submission submission = this.createBareSubmission();

        assertEquals(List.of("Q1", "Q2"), submission.getQuestions("form").stream().map(Question::getText).toList());
    }

    @Test
    void asksInsideASectionThatIsNotShownYet()
        throws RepositoryException
    {
        this.registerConditionEvaluator();
        this.createSchemaVersionWithRequirements();
        this.context.create().resource("/Schemas/schema/1.0/form/section/cond:condition", Map.of(
            SLING_RESOURCE_TYPE, SingleCondition.RESOURCE_TYPE, "comparator", "equals"));
        final Submission submission = this.createBareSubmission();

        assertEquals(List.of("Q1", "Q2"), submission.getQuestions("form").stream().map(Question::getText).toList());
    }

    @Test
    void asksOneRequirementByName()
        throws RepositoryException
    {
        // A requirement groups questions, so the extraction can ask for one group by its name
        this.createSchemaVersionWithRequirements();
        final Submission submission = this.createBareSubmission();

        assertEquals(List.of("Q1", "Q2"),
            submission.getQuestions("form").stream().map(Question::getText).toList());
    }

    @Test
    void asksOneRequirementByItsFullPath()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        final Submission submission = this.createBareSubmission();

        assertEquals(List.of("Q1", "Q2"),
            submission.getQuestions("/Schemas/schema/1.0/form").stream().map(Question::getText).toList());
    }

    @Test
    void asksNothingOfARequirementThatDoesNotApplyYet()
        throws RepositoryException
    {
        // A requirement that does not apply yet gives no questions, so it is not asked too early
        this.registerConditionEvaluator();
        this.createSchemaVersionWithRequirements();
        this.context.create().resource("/Schemas/schema/1.0/form/cond:condition", Map.of(
            SLING_RESOURCE_TYPE, SingleCondition.RESOURCE_TYPE, "comparator", "equals"));
        final Submission submission = this.createBareSubmission();

        assertTrue(submission.getQuestions("form").isEmpty());
    }

    @Test
    void asksNothingOfARequirementThatAsksNoQuestions()
        throws RepositoryException
    {
        // A requirement that is not a form, and a name no requirement has, give no questions
        this.createSchemaVersionWithRequirements();
        final Submission submission = this.createBareSubmission();

        assertTrue(submission.getQuestions("consent").isEmpty());
        assertTrue(submission.getQuestions("nothing-by-that-name").isEmpty());
    }

    @Test
    void asksNothingWhenNoRequirementIsNamed()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        final Submission submission = this.createBareSubmission();

        assertTrue(submission.getQuestions(null).isEmpty());
        assertTrue(submission.getQuestions("   ").isEmpty());
    }

    @Test
    void readsAnAnswerByItsQuestionPathWithinTheSchemaVersion()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID));
        this.context.create().resource("/Submissions/submission/a1", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_1_ID, "value",
            new String[]{ "yes", "and also" }));

        final Submission submission = Objects.requireNonNull(resource.adaptTo(Submission.class));

        assertEquals(List.of("yes", "and also"), submission.getAnswersTo("form/section/q1"));
        assertEquals("yes", submission.getAnswerTo("form/section/q1"));
        // The whole path names the question, never just its end
        assertEquals(List.of(), submission.getAnswersTo("section/q1"));
    }

    @Test
    void readsAnUnaskedOrUnansweredQuestionAsNothing()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID));
        // Asked, but answered with a blank, which is not an answer
        this.context.create().resource("/Submissions/submission/a1", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_1_ID, "value", new String[]{ "   " }));

        final Submission submission = Objects.requireNonNull(resource.adaptTo(Submission.class));

        assertEquals(List.of(), submission.getAnswersTo("form/section/q1"));
        assertNull(submission.getAnswerTo("form/section/q1"));
        assertEquals(List.of(), submission.getAnswersTo("nothing/like/this"));
        assertNull(submission.getAnswerTo("nothing/like/this"));
    }

    @Test
    void readsNoAnswerWhereTheSchemaVersionCannotBeReached()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID));

        assertEquals(List.of(), Objects.requireNonNull(resource.adaptTo(Submission.class)).getAnswersTo("form/q2"));
    }

    /**
     * A submission fulfilling everything the fixture schema asks, except that its second question is answered with
     * exactly the given values.
     *
     * @param q2Values the values answering the second question
     * @return the submission to judge
     */
    private Submission createFulfilledExceptQ2(final String[] q2Values)
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH, Map.of(
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE, "schemaVersion", SCHEMA_VERSION_ID));
        this.context.create().resource("/Submissions/submission/a1", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_1_ID, "value",
            new String[]{ "yes" }));
        this.context.create().resource("/Submissions/submission/a2", Map.of(
            SLING_RESOURCE_TYPE, Answer.RESOURCE_TYPE, "question", QUESTION_2_ID, "value", q2Values));
        this.context.create().resource("/Submissions/submission/d1", Map.of(
            SLING_RESOURCE_TYPE, Document.RESOURCE_TYPE, "fulfills", CONSENT_ID));
        this.context.create().resource("/Submissions/submission/r1", Map.of(
            SLING_RESOURCE_TYPE, Review.RESOURCE_TYPE, "requirement", REB_ID, "tags", new String[] { "approved" }));
        return Objects.requireNonNull(resource.adaptTo(Submission.class));
    }

    @Test
    void findsTheLatestDecisionOnARequirementByItsDate()
        throws RepositoryException
    {
        // The newest is neither the first child nor the last
        final Submission submission = this.submissionWithReviews();
        this.reviewOnDay("r1", REB_ID, 5, "approved");
        this.reviewOnDay("r2", REB_ID, 7, "rejected");
        this.reviewOnDay("r3", REB_ID, 6, "approved");

        assertEquals("r2", submission.findLatestDecisionOn(this.reb()).getName());
    }

    @Test
    void ignoresADecisionOnAnotherRequirement()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        this.reviewOnDay("r1", REB_ID, 6, "approved");
        this.reviewOnDay("r2", CONSENT_ID, 8, "approved");

        assertEquals("r1", submission.findLatestDecisionOn(this.reb()).getName());
    }

    @Test
    void ignoresAReviewStillOpen()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        this.reviewOnDay("r1", REB_ID, 6, "approved");
        this.reviewOnDay("r2", REB_ID, 8, "in-progress");

        assertEquals("r1", submission.findLatestDecisionOn(this.reb()).getName());
    }

    @Test
    void countsAnUndatedDecisionAsTheOldest()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        this.reviewOnDay("r1", REB_ID, 6, "rejected");
        this.context.create().resource("/Submissions/submission/r2", Map.of(
            SLING_RESOURCE_TYPE, Review.RESOURCE_TYPE, "requirement", REB_ID, "tags", new String[] {"approved"}));

        assertEquals("r1", submission.findLatestDecisionOn(this.reb()).getName());
    }

    @Test
    void findsNoDecisionWhileNobodyHasDecided()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        this.reviewOnDay("r1", REB_ID, 6, "in-progress");
        this.reviewOnDay("r2", CONSENT_ID, 7, "approved");

        assertNull(submission.findLatestDecisionOn(this.reb()));
    }

    @Test
    void findsTheLatestDecisionByWhenItWasDecidedNotWritten()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        // Written first, sent back for changes, then approved after the other was decided
        this.reviewOnDay("r1", REB_ID, 5, "approved");
        this.decidedOnDay("r1", 10);
        this.reviewOnDay("r2", REB_ID, 7, "rejected");

        assertEquals("r1", submission.findLatestDecisionOn(this.reb()).getName());
    }

    @Test
    void findsTheReviewAReviewerHasOpenForARequirement()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        this.reviewBy("decided", "anne", REB_ID, "approved");
        this.reviewBy("othersOpen", "bob", REB_ID, "in-progress");
        this.reviewBy("anotherRequirement", "anne", CONSENT_ID, "in-progress");
        this.reviewBy("sentBack", "anne", REB_ID, "changes-requested");

        assertEquals("sentBack", submission.getOpenReview("anne", this.reb()).getName());
    }

    @Test
    void findsNoOpenReviewWhenTheReviewerHasDecided()
        throws RepositoryException
    {
        final Submission submission = this.submissionWithReviews();
        this.reviewBy("decided", "anne", REB_ID, "rejected");

        assertNull(submission.getOpenReview("anne", this.reb()));
    }

    private void reviewBy(final String name, final String reviewer, final String requirement, final String tag)
    {
        this.context.create().resource("/Submissions/submission/" + name, Map.of(SLING_RESOURCE_TYPE,
            Review.RESOURCE_TYPE, "reviewer", reviewer, "requirement", requirement, "tags", new String[] {tag}));
    }

    private void decidedOnDay(final String name, final int day)
    {
        final Calendar decided = Calendar.getInstance();
        decided.set(2026, Calendar.APRIL, day, 9, 0, 0);
        Objects.requireNonNull(Objects.requireNonNull(
            this.context.resourceResolver().getResource("/Submissions/submission/" + name))
            .adaptTo(ModifiableValueMap.class)).put("decidedAt", decided);
    }

    @Test
    void findsTheValidationOfARequirement()
        throws RepositoryException
    {
        final Submission submission = this.createSubmissionWithValidations();
        this.context.create().resource(SUBMISSION_PATH + "/consent_check", Map.of(
            SLING_RESOURCE_TYPE, Validation.RESOURCE_TYPE, "requirement", "is-consent-uuid"));
        this.context.create().resource(SUBMISSION_PATH + "/proposal_check", Map.of(
            SLING_RESOURCE_TYPE, Validation.RESOURCE_TYPE, "requirement", "is-proposal-uuid"));

        assertEquals("proposal_check", submission.findValidation(this.getValidationRequirement()).getName());
    }

    @Test
    void findsNoValidationBeforeTheModelIsAsked()
        throws RepositoryException
    {
        final Submission submission = this.createSubmissionWithValidations();

        assertNull(submission.findValidation(this.getValidationRequirement()));
    }

    // A submission beside two validation requirements, each resolvable by its identifier
    private Submission createSubmissionWithValidations()
        throws RepositoryException
    {
        this.context.create().resource("/Schemas/schema/1.0/is_proposal",
            SLING_RESOURCE_TYPE, ValidationRequirement.RESOURCE_TYPE);
        this.context.create().resource("/Schemas/schema/1.0/is_consent",
            SLING_RESOURCE_TYPE, ValidationRequirement.RESOURCE_TYPE);
        final Session session = Mockito.mock(Session.class);
        this.mockNode(session, "is-proposal-uuid", "/Schemas/schema/1.0/is_proposal");
        this.mockNode(session, "is-consent-uuid", "/Schemas/schema/1.0/is_consent");
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
        return this.context.create().resource(SUBMISSION_PATH, SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE)
            .adaptTo(Submission.class);
    }

    private ValidationRequirement getValidationRequirement()
    {
        return Objects.requireNonNull(this.context.resourceResolver().getResource("/Schemas/schema/1.0/is_proposal"))
            .adaptTo(ValidationRequirement.class);
    }

    // A submission whose reviews can name the schema's requirements and be read for their tags
    private Submission submissionWithReviews()
        throws RepositoryException
    {
        this.createSchemaVersionWithRequirements();
        PropertyTagging.installIn(this.context);
        return this.context.create().resource(SUBMISSION_PATH, SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE)
            .adaptTo(Submission.class);
    }

    private void reviewOnDay(final String name, final String requirement, final int day, final String tag)
    {
        final Calendar reviewed = Calendar.getInstance();
        reviewed.set(2026, Calendar.APRIL, day, 9, 0, 0);
        this.context.create().resource("/Submissions/submission/" + name, Map.of(
            SLING_RESOURCE_TYPE, Review.RESOURCE_TYPE, "requirement", requirement, "tags", new String[] {tag},
            "jcr:created", reviewed));
    }

    private Requirement reb()
    {
        return Objects.requireNonNull(this.context.resourceResolver().getResource("/Schemas/schema/1.0/reb"))
            .adaptTo(ApprovalRequirement.class);
    }

    @Test
    void listsTheWorkflowsRunningOverIt()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/wf:instances",
            SLING_RESOURCE_TYPE, WorkflowInstances.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/wf:instances/review", Map.of(
            SLING_RESOURCE_TYPE, WorkflowInstance.RESOURCE_TYPE, "status", "in-review"));
        this.context.create().resource("/Submissions/submission/wf:instances/reminders", Map.of(
            SLING_RESOURCE_TYPE, WorkflowInstance.RESOURCE_TYPE, "status", "active"));

        final List<WorkflowInstance> instances = resource.adaptTo(Submission.class).getWorkflowInstances();

        assertEquals(2, instances.size());
        assertEquals("in-review", instances.get(0).getStatus());
        assertEquals("active", instances.get(1).getStatus());
    }

    @Test
    void listsTheTasksStillOpenInEveryWorkflow()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/wf:instances",
            SLING_RESOURCE_TYPE, WorkflowInstances.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/wf:instances/review", Map.of(
            SLING_RESOURCE_TYPE, WorkflowInstance.RESOURCE_TYPE, "status", "active"));
        this.context.create().resource("/Submissions/submission/wf:instances/review/decide", Map.of(
            SLING_RESOURCE_TYPE, TaskInstance.RESOURCE_TYPE, "status", TaskInstance.OPEN_STATUS));
        this.context.create().resource("/Submissions/submission/wf:instances/review/fillIn", Map.of(
            SLING_RESOURCE_TYPE, TaskInstance.RESOURCE_TYPE, "status", TaskInstance.COMPLETED_STATUS));
        this.context.create().resource("/Submissions/submission/wf:instances/intake", Map.of(
            SLING_RESOURCE_TYPE, WorkflowInstance.RESOURCE_TYPE, "status", "active"));
        this.context.create().resource("/Submissions/submission/wf:instances/intake/is_proposal", Map.of(
            SLING_RESOURCE_TYPE, TaskInstance.RESOURCE_TYPE, "status", TaskInstance.OPEN_STATUS));

        assertEquals(List.of("decide", "is_proposal"),
            resource.adaptTo(Submission.class).getOpenTasks().stream().map(TaskInstance::getName).toList());
    }

    @Test
    void listsNoWorkflowsWhenTheContainerIsEmpty()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/wf:instances",
            SLING_RESOURCE_TYPE, WorkflowInstances.RESOURCE_TYPE);

        assertTrue(resource.adaptTo(Submission.class).getWorkflowInstances().isEmpty());
    }

    @Test
    void listsNoWorkflowsWhenTheContainerIsMissing()
    {
        // Oak autocreates the container, and sling-mock does not
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);

        assertTrue(resource.adaptTo(Submission.class).getWorkflowInstances().isEmpty());
    }

    @Test
    void doesNotMistakeAnUnrelatedChildForTheWorkflowContainer()
    {
        final Resource resource = this.context.create().resource(SUBMISSION_PATH,
            SLING_RESOURCE_TYPE, Submission.RESOURCE_TYPE);
        this.context.create().resource("/Submissions/submission/wf:instances",
            SLING_RESOURCE_TYPE, "nt:unstructured");
        this.context.create().resource("/Submissions/submission/wf:instances/review", Map.of(
            SLING_RESOURCE_TYPE, WorkflowInstance.RESOURCE_TYPE, "status", "in-review"));

        assertTrue(resource.adaptTo(Submission.class).getWorkflowInstances().isEmpty());
    }
}
