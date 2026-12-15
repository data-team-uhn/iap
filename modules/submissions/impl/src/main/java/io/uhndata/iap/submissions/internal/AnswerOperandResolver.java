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
 * answers then see none, and what they guard is hidden too. A question whose condition depends on its own answer,
 * directly or through other questions, counts as not asked.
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
    private final ThreadLocal<Decisions> decisions = new ThreadLocal<>();

    /**
     * Which questions are asked, and the answers given, as worked out while resolving one outermost operand. Whether a
     * question is asked depends on the answers to other questions, each asked or not in turn, so without remembering, a
     * question many conditions read is checked again along every path that reaches it, and the whole submission is
     * searched for each answer. The answers cannot change meanwhile.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class Decisions
    {
        /** Questions found asked or not, by submission and question. */
        private final Map<Asking, Boolean> asked = new HashMap<>();

        /**
         * The {@code jcr:uuid}s of the questions being checked. Meeting one of them again means its condition depends
         * on its own answer.
         */
        private final Set<String> deciding = new HashSet<>();

        /** How many times a question was met while it was being checked. */
        private int loops;

        /** The answers of each submission, by the submission's path, then by the question's {@code jcr:uuid}. */
        private final Map<String, Map<String, List<Content>>> answers = new HashMap<>();

        /** The submission's answers by question, in document order, read from the repository once. */
        Map<String, List<Content>> answersOf(final Content submission)
        {
            return this.answers.computeIfAbsent(submission.getPath(), path -> {
                final Map<String, List<Content>> found = new HashMap<>();
                collectAnswers(submission, found);
                return found;
            });
        }

        private static void collectAnswers(final Content node, final Map<String, List<Content>> found)
        {
            final String question = node.get(QUESTION_PROPERTY, String.class);
            if (question != null) {
                // An answer holds its runs, never another answer, so its subtree is not searched
                found.computeIfAbsent(question, key -> new ArrayList<>()).add(node);
                return;
            }
            node.getChildren(Content.class).forEach(child -> collectAnswers(child, found));
        }
    }

    /**
     * A question one submission may be asked.
     *
     * @param submission the submission's path
     * @param question the question's {@code jcr:uuid}
     * @version $Id$
     * @since 0.1.0
     */
    private record Asking(String submission, String question)
    {
    }

    /**
     * The {@code jcr:uuid}, the data type and the node of the question an operand names.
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

        Question(final String identifier, final Content node)
        {
            this.identifier = identifier;
            this.type = declaredType(node);
            this.node = node;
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
        final Decisions current = this.decisions.get();
        if (current != null) {
            return this.resolve(operand, context, current);
        }
        final Decisions outermost = new Decisions();
        this.decisions.set(outermost);
        try {
            return this.resolve(operand, context, outermost);
        } finally {
            this.decisions.remove();
        }
    }

    private Operand resolve(final ConditionOperand operand, final Content context, final Decisions current)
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
        return this.isAsked(question, scopes.getLast(), operand, current) ? this.answerTo(question, scopes, current)
            : Operand.of(null, question.type);
    }

    private Operand answerTo(final Question question, final List<Content> scopes, final Decisions current)
    {
        final List<Content> answers = current.answersOf(scopes.getLast()).getOrDefault(question.identifier, List.of());
        return scopes.stream()
            .flatMap(scope -> answers.stream().filter(answer -> isWithin(scope, answer)))
            .findFirst()
            .map(answer -> Operand.of(this.readValues(answer), question.type))
            .orElseGet(() -> Operand.of(null, question.type));
    }

    private static boolean isWithin(final Content scope, final Content answer)
    {
        return answer.getPath().equals(scope.getPath()) || answer.getPath().startsWith(scope.getPath() + "/");
    }

    /**
     * Returns the values of the answer found for the operand.
     *
     * @param answer the answer node
     * @return its recorded value(s), or {@code null} when it holds none
     */
    protected Object readValues(final Content answer)
    {
        return answer.get(VALUE_PROPERTY);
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
            return new Question(reference, submission.getReference(reference, Content.class));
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
        return new Question(questionId, question);
    }

    private boolean isAsked(final Question question, final Content submission, final ConditionOperand operand,
        final Decisions current)
    {
        final Submission asked = submission.as(Submission.class);
        if (question.node == null || asked == null) {
            return true;
        }
        final Asking asking = new Asking(submission.getPath(), question.identifier);
        final Boolean known = current.asked.get(asking);
        if (known != null) {
            return known;
        }
        if (!current.deciding.add(question.identifier)) {
            LOGGER.warn("Whether question {} is asked depends on its own answer, through the operand at {}",
                question.node.getPath(), operand.getPath());
            ErrorLogger.logProblem("Whether a question is asked depends on its own answer",
                problemIn(operand).with("question", question.node.getPath()));
            current.loops++;
            return false;
        }
        final int loopsBefore = current.loops;
        try {
            final boolean result = Stream.iterate(question.node,
                item -> item != null && !item.isOfType(SchemaVersion.RESOURCE_TYPE), Content::getParent)
                .map(AnswerOperandResolver::conditionsOf)
                .filter(Objects::nonNull)
                .allMatch(asked::isApplicable);
            // Through a loop, the outcome depends on which question the check started from, so it is not kept
            if (current.loops == loopsBefore) {
                current.asked.put(asking, result);
            }
            return result;
        } finally {
            current.deciding.remove(question.identifier);
        }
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
