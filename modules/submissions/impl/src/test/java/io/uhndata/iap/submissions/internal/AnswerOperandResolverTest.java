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
package io.uhndata.iap.submissions.internal;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

import javax.jcr.ItemNotFoundException;
import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.conditions.api.Operand;
import io.uhndata.iap.conditions.api.OperandType;
import io.uhndata.iap.conditions.models.Condition;
import io.uhndata.iap.conditions.models.ConditionOperand;
import io.uhndata.iap.conditions.models.Conditionable;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.entities.models.EntityPart;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.schemas.models.Section;
import io.uhndata.iap.submissions.models.Submission;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link AnswerOperandResolver}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AnswerOperandResolverTest
{
    private static final String SLING_RESOURCE_TYPE = "sling:resourceType";

    private static final String SLING_RESOURCE_SUPER_TYPE = "sling:resourceSuperType";

    private static final String ENTITY_TYPE = "data/Entity";

    private static final String SUBMISSION_TYPE = "sub/Submission";

    private static final String INSTANCE_TYPE = "wf/WorkflowInstance";

    private static final String QUESTION_ID = "11111111-2222-3333-4444-555555555555";

    private static final String VERSION_ID = "66666666-7777-8888-9999-000000000000";

    private static final String VERSION_PATH = "/Schemas/schema/1.0";

    /** How many questions the chains of conditions hold: enough for a question to be reached along two paths. */
    private static final int CHAIN_LENGTH = 6;

    private final SlingContext context = new SlingContext();

    private final AnswerOperandResolver resolver = new AnswerOperandResolver();

    @BeforeEach
    void setUp()
    {
        this.context.addModelsForClasses(Content.class, EntityPart.class, ConditionOperand.class, Submission.class,
            SchemaVersion.class, FormRequirement.class, Section.class, Question.class);
        this.context.create().resource(VERSION_PATH, SLING_RESOURCE_TYPE, SchemaVersion.RESOURCE_TYPE);
    }

    /** Creates an operand identifying the target question by the given reference, in a condition of the schema. */
    private ConditionOperand createOperand(final String... reference)
    {
        return this.createOperandAt(VERSION_PATH + "/req/cond:condition/operandA", reference);
    }

    private ConditionOperand createOperandAt(final String path, final String... reference)
    {
        return this.context.create().resource(path, Map.of(
            SLING_RESOURCE_TYPE, ConditionOperand.RESOURCE_TYPE,
            "source", "answer",
            "value", reference)).adaptTo(ConditionOperand.class);
    }

    /** Creates a submission answering the schema version. */
    private Content createSubmission(final String path)
    {
        return this.context.create().resource(path, SLING_RESOURCE_TYPE, SUBMISSION_TYPE, "schemaVersion", VERSION_ID)
            .adaptTo(Content.class);
    }

    /** Lets submissions reach the schema version they answer through the session. */
    private void makeTheVersionReachable()
        throws RepositoryException
    {
        final Node versionNode = Mockito.mock(Node.class);
        Mockito.when(versionNode.getPath()).thenReturn(VERSION_PATH);
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(VERSION_ID)).thenReturn(versionNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
    }

    private void createAnswer(final String path, final String question, final String value)
    {
        this.context.create().resource(path, Map.of("question", question, "value", new String[] { value }));
    }

    /** Creates the section {@code form/details} in a form of the schema version, which submissions reach. */
    private void createFormSection()
        throws RepositoryException
    {
        this.makeTheVersionReachable();
        this.context.create().resource(VERSION_PATH + "/form", SLING_RESOURCE_TYPE, FormRequirement.RESOURCE_TYPE,
            SLING_RESOURCE_SUPER_TYPE, "sch/Requirement", "label", "Form");
        this.context.create().resource(VERSION_PATH + "/form/details", SLING_RESOURCE_TYPE, Section.RESOURCE_TYPE,
            SLING_RESOURCE_SUPER_TYPE, "sch/FormItem", "title", "Details");
    }

    /** Creates the question {@code form/details/q1} in a section of a form, and a submission answering it. */
    private Content createAskedQuestion()
        throws RepositoryException
    {
        this.createFormSection();
        this.context.create().resource(VERSION_PATH + "/form/details/q1", Map.of(SLING_RESOURCE_TYPE,
            Question.RESOURCE_TYPE, SLING_RESOURCE_SUPER_TYPE, "sch/FormItem", "jcr:uuid", QUESTION_ID,
            "text", "How many?", "dataType", "long"));
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "42");
        return submission;
    }

    /** Registers the condition evaluator the submission model asks, which applies every item unless a test says not. */
    private ConditionEvaluator registerEvaluator()
    {
        final ConditionEvaluator evaluator = Mockito.mock(ConditionEvaluator.class);
        Mockito.when(evaluator.applies(Mockito.any(), Mockito.any())).thenReturn(true);
        this.context.registerService(ConditionEvaluator.class, evaluator);
        return evaluator;
    }

    @Test
    void readsTheAnswerToAQuestionTheSubmissionIsAsked()
        throws RepositoryException
    {
        this.registerEvaluator();
        final Content submission = this.createAskedQuestion();

        final Operand resolved = this.resolver.resolve(this.createOperand("form/details/q1"), submission);

        assertEquals(1, resolved.size());
        assertEquals("42", resolved.get(0));
    }

    @Test
    void ignoresTheAnswerToAQuestionTheSubmissionIsNoLongerAsked()
        throws RepositoryException
    {
        final ConditionEvaluator evaluator = this.registerEvaluator();
        Mockito.when(evaluator.applies(Mockito.argThat(Question.class::isInstance), Mockito.any())).thenReturn(false);
        final Content submission = this.createAskedQuestion();

        final Operand resolved = this.resolver.resolve(this.createOperand("form/details/q1"), submission);

        assertEquals(0, resolved.size());
        assertEquals(OperandType.LONG, resolved.getType());
    }

    @Test
    void ignoresTheAnswerToAQuestionInASectionTheSubmissionIsNotAsked()
        throws RepositoryException
    {
        final ConditionEvaluator evaluator = this.registerEvaluator();
        Mockito.when(evaluator.applies(Mockito.argThat(Section.class::isInstance), Mockito.any())).thenReturn(false);
        final Content submission = this.createAskedQuestion();

        assertEquals(0, this.resolver.resolve(this.createOperand("form/details/q1"), submission).size());
    }

    @Test
    void ignoresTheAnswerToAQuestionInAFormTheSubmissionIsNotAsked()
        throws RepositoryException
    {
        final ConditionEvaluator evaluator = this.registerEvaluator();
        Mockito.when(evaluator.applies(Mockito.argThat(FormRequirement.class::isInstance), Mockito.any()))
            .thenReturn(false);
        final Content submission = this.createAskedQuestion();

        assertEquals(0, this.resolver.resolve(this.createOperand("form/details/q1"), submission).size());
    }

    @Test
    void takesAQuestionWhoseConditionDependsOnItsOwnAnswerAsNotAsked()
        throws RepositoryException
    {
        final ConditionEvaluator evaluator = this.registerEvaluator();
        final Content submission = this.createAskedQuestion();
        final ConditionOperand operand = this.createOperand("form/details/q1");
        Mockito.when(evaluator.applies(Mockito.argThat(Question.class::isInstance), Mockito.any()))
            .thenAnswer(invocation -> this.resolver.resolve(operand, submission).size() > 0);

        assertEquals(0, this.resolver.resolve(operand, submission).size());
    }

    /**
     * Creates answered questions {@code form/details/q0}, {@code q1} and so on, a submission answering them, and an
     * operand naming each question.
     */
    private Content createAnsweredQuestions(final int count)
        throws RepositoryException
    {
        this.createFormSection();
        final Content submission = this.createSubmission("/Submissions/sub");
        for (int i = 0; i < count; i++) {
            final String identifier = String.format("00000000-0000-0000-0000-%012d", i);
            this.context.create().resource(VERSION_PATH + "/form/details/q" + i, Map.of(SLING_RESOURCE_TYPE,
                Question.RESOURCE_TYPE, SLING_RESOURCE_SUPER_TYPE, "sch/FormItem", "jcr:uuid", identifier,
                "text", "Question " + i, "dataType", "text"));
            this.createAnswer("/Submissions/sub/a" + i, identifier, "yes");
            this.createOperandAt(VERSION_PATH + "/operands/q" + i, "form/details/q" + i);
        }
        return submission;
    }

    /** Whether the operand naming this question resolves to an answer; a question not asked has none. */
    private boolean isAnswered(final String question, final Content submission)
    {
        final ConditionOperand operand = this.context.resourceResolver()
            .getResource(VERSION_PATH + "/operands/" + question).adaptTo(ConditionOperand.class);
        return this.resolver.resolve(operand, submission).size() > 0;
    }

    /** Whether the questions right before this one in its section, up to the given number, are all answered. */
    private boolean arePreviousAnswered(final Question question, final int previous, final Content submission)
    {
        final List<String> names = question.getParent().getChildren(Content.class).stream()
            .map(Content::getName)
            .toList();
        final int index = names.indexOf(question.getName());
        return names.subList(Math.max(0, index - previous), index).stream()
            .allMatch(name -> this.isAnswered(name, submission));
    }

    /** Registers, as the condition evaluator the submission model asks, rules applying questions by their name. */
    private QuestionRules registerRules(final Predicate<Question> byDefault)
    {
        final QuestionRules rules = new QuestionRules(byDefault);
        this.context.registerService(ConditionEvaluator.class, rules);
        return rules;
    }

    /**
     * A condition evaluator applying each question by a rule given for its name, or else by a default one, and every
     * other item always. It counts how often each question is checked.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class QuestionRules implements ConditionEvaluator
    {
        private final Predicate<Question> byDefault;

        private final Map<String, Predicate<Question>> rules = new HashMap<>();

        private final Map<String, Integer> checks = new HashMap<>();

        QuestionRules(final Predicate<Question> byDefault)
        {
            this.byDefault = byDefault;
        }

        QuestionRules rule(final String question, final Predicate<Question> rule)
        {
            this.rules.put(question, rule);
            return this;
        }

        /** How many times each question was checked, by name. */
        Map<String, Integer> checks()
        {
            return this.checks;
        }

        @Override
        public boolean isSatisfied(final Condition condition, final Content context)
        {
            return true;
        }

        @Override
        public boolean applies(final Conditionable item, final Content context)
        {
            if (!(item instanceof final Question question)) {
                return true;
            }
            this.checks.merge(question.getName(), 1, Integer::sum);
            return this.rules.getOrDefault(question.getName(), this.byDefault).test(question);
        }
    }

    @Test
    void checksEachQuestionOnceAlongAChainOfConditions()
        throws RepositoryException
    {
        // Each question is asked when the two before it are answered
        final Content submission = this.createAnsweredQuestions(CHAIN_LENGTH);
        final QuestionRules rules = this.registerRules(question -> this.arePreviousAnswered(question, 2, submission));

        assertTrue(this.isAnswered("q" + (CHAIN_LENGTH - 1), submission));
        assertEquals(CHAIN_LENGTH, rules.checks().size());
        assertTrue(rules.checks().values().stream().allMatch(times -> times == 1), rules.checks()::toString);
    }

    @Test
    void keepsWhatTheQuestionsAboveALoopDecided()
        throws RepositoryException
    {
        // Each question is asked when the two before it are answered, but q0 and q1 decide each other
        final Content submission = this.createAnsweredQuestions(CHAIN_LENGTH);
        final QuestionRules rules = this.registerRules(question -> this.arePreviousAnswered(question, 2, submission))
            .rule("q0", question -> this.isAnswered("q1", submission))
            .rule("q1", question -> !this.isAnswered("q0", submission));

        this.isAnswered("q" + (CHAIN_LENGTH - 1), submission);

        for (int i = 2; i < CHAIN_LENGTH; i++) {
            assertEquals(1, rules.checks().get("q" + i), rules.checks()::toString);
        }
    }

    @Test
    void keepsWhatAQuestionCheckedFromInsideALoopDecided()
        throws RepositoryException
    {
        // q0 and q1 decide each other, and q1 also reads q5, which a chain of its own decides: q5 reads q3 and q4, and
        // q4 reads q2 and q3
        final Content submission = this.createAnsweredQuestions(CHAIN_LENGTH);
        final QuestionRules rules = this.registerRules(question -> this.arePreviousAnswered(question, 2, submission))
            .rule("q0", question -> this.isAnswered("q1", submission))
            .rule("q1", question -> !this.isAnswered("q0", submission) && this.isAnswered("q5", submission))
            .rule("q2", question -> true)
            .rule("q3", question -> this.isAnswered("q2", submission));

        this.isAnswered("q0", submission);

        for (int i = 2; i < CHAIN_LENGTH; i++) {
            assertEquals(1, rules.checks().get("q" + i), rules.checks()::toString);
        }
    }

    @Test
    void doesNotKeepWhatAQuestionOnALoopDecided()
        throws RepositoryException
    {
        // q0 is asked when q1 is answered, and q1 when q0 is not. Checked first, q0 is asked; checked from q1, it is
        // not. q2 and q3 read the two in either order, and both find them asked.
        final Content submission = this.createAnsweredQuestions(4);
        this.registerRules(question -> true)
            .rule("q0", question -> this.isAnswered("q1", submission))
            .rule("q1", question -> !this.isAnswered("q0", submission))
            .rule("q2", question -> this.isAnswered("q1", submission) && this.isAnswered("q0", submission))
            .rule("q3", question -> this.isAnswered("q0", submission) && this.isAnswered("q1", submission));

        assertTrue(this.isAnswered("q2", submission));
        assertTrue(this.isAnswered("q3", submission));
    }

    @Test
    void reportsAQuestionDependingOnItsOwnAnswerOnce()
        throws RepositoryException
    {
        // q3 reads q1 directly and through q2, so the loop between q0 and q1 is met at q1 twice
        final Content submission = this.createAnsweredQuestions(4);
        this.registerRules(question -> true)
            .rule("q0", question -> this.isAnswered("q1", submission))
            .rule("q1", question -> !this.isAnswered("q0", submission))
            .rule("q2", question -> this.isAnswered("q1", submission))
            .rule("q3", question -> this.isAnswered("q1", submission) && this.isAnswered("q2", submission));
        final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);
        ErrorLogger.setService(recorder);
        try {
            this.isAnswered("q3", submission);

            Mockito.verify(recorder).logProblem(Mockito.anyString(), Mockito.any());
        } finally {
            ErrorLogger.unsetService(recorder);
        }
    }

    @Test
    void startsAfreshAfterAnOperandFailed()
        throws RepositoryException
    {
        final Content submission = this.createAnsweredQuestions(2);
        final QuestionRules rules = this.registerRules(question -> true)
            .rule("q1", question -> {
                this.isAnswered("q0", submission);
                throw new IllegalStateException("A broken condition");
            });
        assertThrows(IllegalStateException.class, () -> this.isAnswered("q1", submission));

        rules.rule("q0", question -> false);

        assertFalse(this.isAnswered("q0", submission));
    }

    @Test
    void readsTheAnswersOfASubmissionOnceAlongAChainOfConditions()
        throws RepositoryException
    {
        final Content submission = Mockito.spy(this.createAnsweredQuestions(CHAIN_LENGTH));
        this.registerRules(question -> this.arePreviousAnswered(question, 1, submission));

        assertTrue(this.isAnswered("q" + (CHAIN_LENGTH - 1), submission));

        Mockito.verify(submission).getChildren(Content.class);
    }

    @Test
    void seesAnAnswerGivenBetweenTwoConditions()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        final Content submission = this.createSubmission("/Submissions/sub");
        assertEquals(0, this.resolver.resolve(operand, submission).size());

        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "yes");

        assertEquals("yes", this.resolver.resolve(operand, submission).get(0));
    }

    @Test
    void doesNotTakeANodeOfASimilarNameAsPartOfTheContext()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "first");
        final Content part = this.context.create().resource("/Submissions/sub/part1").adaptTo(Content.class);
        this.createAnswer("/Submissions/sub/part10/a1", QUESTION_ID, "second");

        assertEquals("first", this.resolver.resolve(operand, part).get(0));
    }

    @Test
    void forgetsWhatItWorkedOutOnceTheOutermostOperandIsResolved()
        throws RepositoryException
    {
        final ConditionEvaluator evaluator = this.registerEvaluator();
        final Content submission = this.createAskedQuestion();
        final ConditionOperand operand = this.createOperand("form/details/q1");
        assertEquals(1, this.resolver.resolve(operand, submission).size());

        Mockito.when(evaluator.applies(Mockito.argThat(Question.class::isInstance), Mockito.any())).thenReturn(false);

        assertEquals(0, this.resolver.resolve(operand, submission).size());
    }

    @Test
    void implementsTheAnswerSource()
    {
        assertEquals("answer", this.resolver.getSource());
    }

    @Test
    void resolvesAnswersByQuestionUuid()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "yes");

        final Operand resolved = this.resolver.resolve(operand, submission);

        assertEquals(1, resolved.size());
        assertEquals("yes", resolved.get(0));
        // Without a JCR session the question node cannot be loaded, so its type stays unknown
        assertNull(resolved.getType());
    }

    @Test
    void resolvesAnswersByQuestionPath()
        throws RepositoryException
    {
        this.makeTheVersionReachable();
        final ConditionOperand operand = this.createOperand("form/q1");
        this.context.create().resource("/Schemas/schema/1.0/form/q1", Map.of(
            "jcr:uuid", QUESTION_ID, "dataType", "long"));
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "42");

        final Operand resolved = this.resolver.resolve(operand, submission);

        assertEquals(1, resolved.size());
        assertEquals("42", resolved.get(0));
        // The question's own declared data type steers the comparison type unification
        assertEquals(OperandType.LONG, resolved.getType());
    }

    @Test
    void resolvesAQuestionPathInAWorkflowsGuardAgainstTheSubmissionsSchemaVersion()
        throws RepositoryException
    {
        this.makeTheVersionReachable();
        this.context.create().resource("/WorkflowDefinitions/timeOff/v1", SLING_RESOURCE_TYPE, ENTITY_TYPE);
        final ConditionOperand operand =
            this.createOperandAt("/WorkflowDefinitions/timeOff/v1/route/toLong/cond:condition/operandA", "form/q1");
        this.context.create().resource("/Schemas/schema/1.0/form/q1", Map.of(
            "jcr:uuid", QUESTION_ID, "dataType", "long"));
        this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "42");
        final Content instance = this.context.create().resource("/Submissions/sub/wf:instances/timeOff",
            SLING_RESOURCE_TYPE, INSTANCE_TYPE).adaptTo(Content.class);

        final Operand resolved = this.resolver.resolve(operand, instance);

        assertEquals("42", resolved.get(0));
        assertEquals(OperandType.LONG, resolved.getType());
    }

    @Test
    void resolvesAQuestionPathInASystemWorkflowsStartGuardAgainstTheTargetsSchemaVersion()
        throws RepositoryException
    {
        this.makeTheVersionReachable();
        this.context.create().resource("/SystemWorkflows/escalate/v1", SLING_RESOURCE_TYPE, ENTITY_TYPE);
        final ConditionOperand operand =
            this.createOperandAt("/SystemWorkflows/escalate/v1/requested/cond:condition/operandA", "form/q1");
        this.context.create().resource("/Schemas/schema/1.0/form/q1", Map.of("jcr:uuid", QUESTION_ID));
        final Content target = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "yes");

        assertEquals("yes", this.resolver.resolve(operand, target).get(0));
    }

    @Test
    void takesAnIdentifierOnlyInTheLowerCaseTheRepositoryWrites()
    {
        // Spelt otherwise, it is a path, which leads nowhere
        final String upper = "AAAAAAAA-2222-3333-4444-555555555555";
        final ConditionOperand operand = this.createOperand(upper);
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", upper, "yes");

        assertTrue(this.resolver.resolve(operand, submission).isEmpty());
    }

    @Test
    void uuidReferencesLoadTheQuestionTypeThroughTheSession()
        throws RepositoryException
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        this.context.create().resource("/Schemas/schema/1.0/form/q1", Map.of(
            "jcr:uuid", QUESTION_ID, "dataType", "long"));
        final Node questionNode = Mockito.mock(Node.class);
        Mockito.when(questionNode.getPath()).thenReturn("/Schemas/schema/1.0/form/q1");
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(QUESTION_ID)).thenReturn(questionNode);
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "42");

        final Operand resolved = this.resolver.resolve(operand, submission);

        assertEquals(OperandType.LONG, resolved.getType());
    }

    @Test
    void uuidReferencesTolerateUnresolvableIdentifiers()
        throws RepositoryException
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        final Session session = Mockito.mock(Session.class);
        Mockito.when(session.getNodeByIdentifier(QUESTION_ID)).thenThrow(new ItemNotFoundException());
        this.context.registerAdapter(ResourceResolver.class, Session.class, session);
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "yes");

        // The answer is still matched by the identifier itself; only the type stays unknown
        final Operand resolved = this.resolver.resolve(operand, submission);

        assertEquals("yes", resolved.get(0));
        assertNull(resolved.getType());
    }

    @Test
    void prefersTheAnswerClosestToTheContext()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/block1/a1", QUESTION_ID, "one");
        final Content block2 = this.context.create().resource("/Submissions/sub/block2")
            .adaptTo(Content.class);
        this.createAnswer("/Submissions/sub/block2/a2", QUESTION_ID, "two");

        // Evaluated inside the second repeated block, its own answer wins over the document-order first one
        final Operand resolved = this.resolver.resolve(operand, block2);

        assertEquals("two", resolved.get(0));
    }

    @Test
    void widensTheSearchToTheEnclosingSubmission()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/block1/a1", QUESTION_ID, "one");
        final Content block2 = this.context.create().resource("/Submissions/sub/block2")
            .adaptTo(Content.class);

        // No answer inside block2 itself, so the search widens to the whole submission
        final Operand resolved = this.resolver.resolve(operand, block2);

        assertEquals("one", resolved.get(0));
    }

    @Test
    void resolvesToEmptyWhenThereIsNoAnswer()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        final Content submission = this.createSubmission("/Submissions/sub");

        assertTrue(this.resolver.resolve(operand, submission).isEmpty());
    }

    @Test
    void readsTheSubmissionsAnswerFromAWorkflowInstance()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "40");
        final Content instance = this.context.create().resource("/Submissions/sub/wf:instances/timeOff",
            SLING_RESOURCE_TYPE, INSTANCE_TYPE).adaptTo(Content.class);

        assertEquals("40", this.resolver.resolve(operand, instance).get(0));
    }

    @Test
    void doesNotReadAnotherSubmissionsAnswer()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        final Content mine = this.createSubmission("/Submissions/mine");
        this.createSubmission("/Submissions/theirs");
        this.createAnswer("/Submissions/theirs/a1", QUESTION_ID, "theirs");

        assertTrue(this.resolver.resolve(operand, mine).isEmpty());
    }

    @Test
    void findsNoAnswerOutsideASubmission()
    {
        final ConditionOperand operand = this.createOperand(QUESTION_ID);
        this.createSubmission("/Submissions/theirs");
        this.createAnswer("/Submissions/theirs/a1", QUESTION_ID, "theirs");
        final Content orphan = this.context.create().resource("/orphan/deeply/nested").adaptTo(Content.class);

        assertTrue(this.resolver.resolve(operand, orphan).isEmpty());
    }

    @Test
    void resolvesToEmptyWhenTheQuestionIsNotIdentified()
    {
        final ConditionOperand operand = this.createOperand();
        final Content submission = this.createSubmission("/Submissions/sub");

        assertTrue(this.resolver.resolve(operand, submission).isEmpty());
    }

    @Test
    void resolvesToEmptyWhenThePathDoesNotResolve()
        throws RepositoryException
    {
        this.makeTheVersionReachable();
        final ConditionOperand operand = this.createOperand("form/missing");
        final Content submission = this.createSubmission("/Submissions/sub");

        assertTrue(this.resolver.resolve(operand, submission).isEmpty());
    }

    @Test
    void resolvesToEmptyWhenThePathIsNotReferenceable()
        throws RepositoryException
    {
        this.makeTheVersionReachable();
        final ConditionOperand operand = this.createOperand("form/q1");
        // The question exists but has no jcr:uuid to match answers against
        this.context.create().resource("/Schemas/schema/1.0/form/q1", Map.of("text", "Question?"));
        final Content submission = this.createSubmission("/Submissions/sub");

        assertTrue(this.resolver.resolve(operand, submission).isEmpty());
    }

    @Test
    void resolvesToEmptyWhenTheSubmissionCannotReachItsSchemaVersion()
    {
        final ConditionOperand operand = this.createOperand("form/q1");
        this.context.create().resource("/Schemas/schema/1.0/form/q1", Map.of("jcr:uuid", QUESTION_ID));
        final Content submission = this.createSubmission("/Submissions/sub");
        this.createAnswer("/Submissions/sub/a1", QUESTION_ID, "yes");

        assertTrue(this.resolver.resolve(operand, submission).isEmpty());
    }
}
