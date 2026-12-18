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

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.osgi.service.component.annotations.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.conditions.api.AnswerDependencies;
import io.uhndata.iap.conditions.api.Operand;
import io.uhndata.iap.conditions.api.OperandType;
import io.uhndata.iap.conditions.models.ConditionOperand;
import io.uhndata.iap.conditions.models.Conditionable;
import io.uhndata.iap.conditions.spi.OperandResolver;
import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.schemas.models.FormItem;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.submissions.models.Submission;

/**
 * Resolves {@code answer} operands: a submission's recorded answer to one of its schema's questions. The operand's
 * value names the question, by its {@code jcr:uuid} or by its path within the schema version the submission answers.
 * A path tells apart questions of the same name in different sections, and means the same wherever the condition is
 * defined: in that schema version, or in a workflow running over the submission. The question's {@code dataType} is
 * the type of the resolved operand, which decides how the evaluator compares it.
 *
 * <p>
 * The answer is any node whose {@code question} property references that question. It is looked up nearest scope
 * first: the context's own subtree, then one ancestor at a time up to the submission holding the context. A
 * condition evaluated inside a node that holds its own answer to the question sees that answer, before any other in
 * the submission. A context outside any submission has no answer.
 * </p>
 *
 * <p>
 * An answer counts only while the submission is asked its question: while the question, every section around it and
 * its form all apply. Changing an answer can hide questions that were already answered. Conditions that read their
 * answers then see none, and what they guard is hidden too. When checking whether a question is asked comes back to
 * that same question, through its own answer or those of others, it counts as not asked at that point.
 * </p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component
public class AnswerOperandResolver implements OperandResolver
{
    /** The property through which an answer node references its question. */
    private static final String QUESTION_PROPERTY = "question";

    /** The property holding an answer node's values. */
    private static final String VALUE_PROPERTY = "value";

    /** The property holding a question node's data type. */
    private static final String DATA_TYPE_PROPERTY = "dataType";

    /**
     * A {@code jcr:uuid} as Oak writes it, in lower case. {@link AnswerDependencies} finds what depends on a question
     * by that exact spelling, so no other spelling names a question.
     */
    private static final Pattern UUID_FORMAT =
        Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

    private static final Logger LOGGER = LoggerFactory.getLogger(AnswerOperandResolver.class);

    /** What this thread has worked out while resolving its outermost operand, which nested operands share. */
    private final ThreadLocal<Resolution> resolutions = new ThreadLocal<>();

    /**
     * What one outermost operand has worked out, shared by every operand it leads to: which questions are asked, and
     * every answer in the submission. Whether a question is asked can depend on the answer to another question, which
     * can depend on a third, so the same questions come up many times. Each is checked once, unless it sits on a loop
     * of questions whose conditions read one another, and the answers are read once. This is safe because the answers
     * do not change while an operand is resolved, and one outermost operand concerns one submission.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class Resolution
    {
        /** Where {@link #loopedBackTo} stands while no loop has been met. */
        private static final int NO_LOOP = Integer.MAX_VALUE;

        /** Whether each question is asked, by its {@code jcr:uuid}. */
        private final Map<String, Boolean> askedByQuestion = new HashMap<>();

        /** The questions being checked, the outermost first. Meeting one of them again is a loop. */
        private final List<String> beingChecked = new ArrayList<>();

        /** The questions reported as depending on their own answer, so that each is reported once. */
        private final Set<String> reported = new HashSet<>();

        /** The outermost place in {@link #beingChecked} that a loop met by the current check led back to. */
        private int loopedBackTo = NO_LOOP;

        /** Every answer in the submission, by its question's {@code jcr:uuid}, in document order; read on first use. */
        private Map<String, List<Content>> answersByQuestion;

        /**
         * Whether a question is asked: known already, or worked out by the given check. A question met again while it
         * is being checked counts as not asked there, and is reported once. The outcome of every question on such a
         * loop depends on where the check started, so it is not kept. A question outside the loop is kept.
         */
        boolean isAsked(final String question, final BooleanSupplier check, final Runnable reportLoop)
        {
            final Boolean known = this.askedByQuestion.get(question);
            if (known != null) {
                return known;
            }
            final int loopTarget = this.beingChecked.indexOf(question);
            return loopTarget >= 0 ? this.meetAgain(question, loopTarget, reportLoop) : this.check(question, check);
        }

        private boolean meetAgain(final String question, final int loopTarget, final Runnable reportLoop)
        {
            this.loopedBackTo = Math.min(this.loopedBackTo, loopTarget);
            if (this.reported.add(question)) {
                reportLoop.run();
            }
            return false;
        }

        private boolean check(final String question, final BooleanSupplier check)
        {
            final int depth = this.beingChecked.size();
            final int outerLoop = this.loopedBackTo;
            this.loopedBackTo = NO_LOOP;
            this.beingChecked.add(question);
            try {
                final boolean asked = check.getAsBoolean();
                final boolean onALoop = this.loopedBackTo <= depth;
                if (!onALoop) {
                    this.askedByQuestion.put(question, asked);
                }
                return asked;
            } finally {
                this.beingChecked.remove(depth);
                // The questions checked around this one are on any loop met here that led back to them
                this.loopedBackTo = Math.min(outerLoop, this.loopedBackTo);
            }
        }

        /** The submission's answers to one question, in document order. */
        List<Content> answersTo(final String question, final Content submission)
        {
            if (this.answersByQuestion == null) {
                this.answersByQuestion = new HashMap<>();
                collectAnswers(submission, this.answersByQuestion);
            }
            return this.answersByQuestion.getOrDefault(question, List.of());
        }

        private static void collectAnswers(final Content node, final Map<String, List<Content>> found)
        {
            final String question = node.get(QUESTION_PROPERTY, String.class);
            if (question != null) {
                found.computeIfAbsent(question, key -> new ArrayList<>()).add(node);
            }
            node.getChildren(Content.class).forEach(child -> collectAnswers(child, found));
        }
    }

    /**
     * The {@code jcr:uuid}, the data type and the node of the question an operand names, and that operand.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class Question
    {
        private final String identifier;

        private final OperandType type;

        /** The question node; {@code null} if this session cannot read it. */
        private final Content node;

        private final ConditionOperand operand;

        Question(final String identifier, final Content node, final ConditionOperand operand)
        {
            this.identifier = identifier;
            this.type = declaredType(node);
            this.node = node;
            this.operand = operand;
        }
    }

    @Override
    public String getSource()
    {
        return AnswerDependencies.ANSWER_SOURCE;
    }

    @Override
    public Operand resolve(final ConditionOperand operand, final Content context)
    {
        final Resolution current = this.resolutions.get();
        return current == null ? this.resolveOutermost(operand, context)
            : this.resolveWithin(operand, context, current);
    }

    private Operand resolveOutermost(final ConditionOperand operand, final Content context)
    {
        final Resolution outermost = new Resolution();
        this.resolutions.set(outermost);
        try {
            return this.resolveWithin(operand, context, outermost);
        } finally {
            this.resolutions.remove();
        }
    }

    private Operand resolveWithin(final ConditionOperand operand, final Content context, final Resolution current)
    {
        final String[] value = operand.getValue();
        if (value == null || value.length == 0) {
            LOGGER.warn("Answer operand at {} does not identify a question", operand.getPath());
            return Operand.NO_VALUES;
        }
        final List<Content> scopes = scopesUpToSubmission(context);
        if (scopes.isEmpty()) {
            return Operand.NO_VALUES;
        }
        final Question question = this.resolveQuestion(value[0], operand, scopes.getLast());
        if (question == null) {
            return Operand.NO_VALUES;
        }
        return isAsked(question, scopes.getLast(), current) ? answerTo(question, scopes, current)
            : Operand.of(null, question.type);
    }

    private static Operand answerTo(final Question question, final List<Content> scopes, final Resolution current)
    {
        final List<Content> answers = current.answersTo(question.identifier, scopes.getLast());
        return scopes.stream()
            .flatMap(scope -> answers.stream().filter(answer -> isWithin(scope, answer)))
            .findFirst()
            .map(answer -> Operand.of(answer.get(VALUE_PROPERTY), question.type))
            .orElseGet(() -> Operand.of(null, question.type));
    }

    private static boolean isWithin(final Content scope, final Content answer)
    {
        return (answer.getPath() + "/").startsWith(scope.getPath() + "/");
    }

    private static List<Content> scopesUpToSubmission(final Content context)
    {
        final List<Content> scopes = new ArrayList<>();
        for (Content scope = context; scope != null; scope = scope.getParent()) {
            scopes.add(scope);
            if (scope.isOfType(Submission.RESOURCE_TYPE)) {
                return scopes;
            }
        }
        return List.of();
    }

    private Question resolveQuestion(final String reference, final ConditionOperand operand, final Content submission)
    {
        if (UUID_FORMAT.matcher(reference).matches()) {
            // The question node is read only for its type. If it cannot be read, the type is inferred from the values.
            return new Question(reference, submission.getReference(reference, Content.class), operand);
        }
        final SchemaVersion version = schemaVersionOf(submission);
        final Content question = version == null ? null : version.getChild(reference, Content.class);
        if (question == null) {
            LOGGER.warn("Answer operand at {} names question {}, which the schema version of {} lacks",
                operand.getPath(), reference, submission.getPath());
            ErrorLogger.logProblem("An answer operand names a question the submission's schema version does not have",
                problemIn(operand).with("question", reference).with("submission", submission.getPath()));
            return null;
        }
        final String questionId = question.get("jcr:uuid", String.class);
        if (questionId == null) {
            LOGGER.warn("Answer operand at {} references non-referenceable question {}", operand.getPath(),
                question.getPath());
            ErrorLogger.logProblem("An answer operand names something that is not a question",
                problemIn(operand).with("question", question.getPath()));
            return null;
        }
        return new Question(questionId, question, operand);
    }

    private static boolean isAsked(final Question question, final Content submission, final Resolution current)
    {
        final Submission answering = submission.as(Submission.class);
        return question.node == null || answering == null || current.isAsked(question.identifier,
            () -> appliesAround(question.node, answering), () -> reportLoop(question));
    }

    /** Whether the question applies to the submission, with every section and form around it. */
    private static boolean appliesAround(final Content question, final Submission submission)
    {
        return Stream.iterate(question, item -> item != null && !item.isOfType(SchemaVersion.RESOURCE_TYPE),
            Content::getParent)
            .map(AnswerOperandResolver::conditionsOf)
            .filter(Objects::nonNull)
            .allMatch(submission::isApplicable);
    }

    private static void reportLoop(final Question question)
    {
        LOGGER.warn("Whether question {} is asked depends on its own answer, through the operand at {}",
            question.node.getPath(), question.operand.getPath());
        ErrorLogger.logProblem("Whether a question is asked depends on its own answer",
            problemIn(question.operand).with("question", question.node.getPath()));
    }

    // The type is checked first: adapting a requirement to FormItem returns some other kind of item, not null
    private static Conditionable conditionsOf(final Content item)
    {
        if (item.isOfType(FormItem.RESOURCE_TYPE)) {
            return item.as(FormItem.class);
        }
        return item.isOfType(Requirement.RESOURCE_TYPE) ? item.as(Requirement.class) : null;
    }

    private static ErrorContext problemIn(final ConditionOperand operand)
    {
        return ErrorContext.of(AnswerOperandResolver.class, "resolve").about(operand.getPath());
    }

    private static SchemaVersion schemaVersionOf(final Content submission)
    {
        return Optional.ofNullable(submission.as(Submission.class)).map(Submission::findSchemaVersion).orElse(null);
    }

    private static OperandType declaredType(final Content question)
    {
        final String dataType = question == null ? null : question.get(DATA_TYPE_PROPERTY, String.class);
        return dataType == null ? null : OperandType.parse(dataType);
    }
}
