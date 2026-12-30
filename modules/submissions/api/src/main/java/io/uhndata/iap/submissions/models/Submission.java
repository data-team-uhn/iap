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

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.OSGiService;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.conditions.api.ConditionEvaluator;
import io.uhndata.iap.conditions.models.Conditionable;
import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.schemas.models.OfferedOption;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.schemas.models.Validation;
import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.models.WorkflowInstance;
import io.uhndata.iap.workflows.models.WorkflowInstances;

/**
 * A Sling Model wrapping a {@code sub:Submission} node: what a submitter files against one schema version. It holds
 * the answers to the schema's questions, the documents, and the feedback on the submission.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = Submission.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class Submission extends Entity
{
    /** The {@code sling:resourceType} of a {@code sub:Submission} node. */
    public static final String RESOURCE_TYPE = "sub/Submission";

    /** The {@code lifecycle} tag a submission carries until it is submitted. */
    public static final String DRAFT_TAG = "draft";

    /** The {@code lifecycle} tag a submission carries while it is back with its team for changes. */
    public static final String CHANGES_REQUESTED_TAG = "changes-requested";

    /** The {@code lifecycle} tag a submission carries once the reviewers have accepted it. */
    public static final String APPROVED_TAG = "approved";

    @OSGiService
    private ConditionEvaluator conditionEvaluator;

    @ValueMapValue
    private String title;

    @ValueMapValue
    private String schemaVersion;

    @ValueMapValue
    private String schema;

    @ValueMapValue
    private String dossier;

    @ValueMapValue
    private String follows;

    @ValueMapValue
    private String followUpKind;

    /**
     * The submission's title, as people read it.
     *
     * @return the title
     */
    @NotNull
    public String getTitle()
    {
        return this.title;
    }

    /**
     * The schema version this submission answers. It fails where this session cannot read the version.
     *
     * @return the schema version
     */
    @NotNull
    public SchemaVersion getSchemaVersion()
    {
        return Objects.requireNonNull(this.findSchemaVersion(), "Missing mandatory schemaVersion reference");
    }

    /**
     * The schema version this submission answers, where this session can read it. The reference is mandatory, but a
     * session that may not read the version resolves nothing.
     *
     * @return the schema version; {@code null} if this session cannot resolve the reference
     * @since 0.1.0
     */
    @Nullable
    public SchemaVersion findSchemaVersion()
    {
        return this.getReference(this.schemaVersion, SchemaVersion.class);
    }

    /**
     * The schema this submission answers, whichever of its versions it was raised against.
     *
     * @return the schema
     */
    @NotNull
    public Schema getSchema()
    {
        return Objects.requireNonNull(this.getReference(this.schema, Schema.class),
            "Missing mandatory schema reference");
    }

    /**
     * The dossier this submission belongs to, grouping it with related submissions such as its renewals.
     *
     * @return the dossier; {@code null} if it belongs to none, or if this session cannot resolve the reference
     */
    @Nullable
    public Dossier getDossier()
    {
        return this.getReference(this.dossier, Dossier.class);
    }

    /**
     * The submissions this one is grouped with, itself included. Readers ask this rather than for the dossier, so
     * that a submission belonging to no dossier needs no special case.
     *
     * @return the dossier's submissions as last saved, oldest first; just this submission when it belongs to no
     *         dossier
     */
    @NotNull
    public List<Submission> getRelatedSubmissions()
    {
        final Dossier group = this.getDossier();
        return group == null ? List.of(this) : group.getSubmissions();
    }

    /**
     * The submission this one follows, such as the study an amendment changes.
     *
     * @return the followed submission; {@code null} if this is not a follow-up, or if this session cannot resolve the
     *         reference
     */
    @Nullable
    public Submission getFollows()
    {
        return this.getReference(this.follows, Submission.class);
    }

    /**
     * What kind of follow-up this is, as the schema that offered it names the kind.
     *
     * @return the kind, such as "Amendment"; {@code null} if this is not a follow-up
     */
    @Nullable
    public String getFollowUpKind()
    {
        return this.followUpKind;
    }

    /**
     * The submitter's answers to the schema's questions.
     *
     * @return the answers; empty if there are none
     */
    @NotNull
    public List<Answer> getAnswers()
    {
        return this.getChildren(Answer.RESOURCE_TYPE, Answer.class);
    }

    /**
     * Returns what a model decided for one validation of the schema. Whether it decided anything yet is the
     * result's {@link ValidationResult#getOutcome() outcome}.
     *
     * @param validation the validation to look up
     * @return its result, or {@code null} if no result names this validation
     */
    @Nullable
    public ValidationResult findValidationResult(@NotNull final Validation validation)
    {
        return this.getChildren(ValidationResult.RESOURCE_TYPE, ValidationResult.class).stream()
            .filter(result -> result.isAbout(validation))
            .findFirst()
            .orElse(null);
    }

    /**
     * The documents of this submission, including the empty ones nothing has been uploaded into.
     *
     * @return the documents; empty if there are none
     */
    @NotNull
    public List<Document> getDocuments()
    {
        return this.getChildren(Document.RESOURCE_TYPE, Document.class);
    }

    /**
     * The document of this submission that fulfills a requirement.
     *
     * @param requirement the requirement to look up
     * @return the document, empty if nothing has been uploaded into it; {@code null} if there is none
     */
    @Nullable
    public Document findDocumentFor(@NotNull final Requirement requirement)
    {
        return this.getDocuments().stream()
            .filter(document -> document.isFulfilling(requirement))
            .findFirst()
            .orElse(null);
    }

    /**
     * The reviews of this submission.
     *
     * @return the reviews; empty if there are none
     */
    @NotNull
    public List<Review> getReviews()
    {
        return this.getChildren(Review.RESOURCE_TYPE, Review.class);
    }

    /**
     * The latest decision on one requirement, which is where that requirement now stands: the most recent review of
     * it that approved or rejected it. Reviews still open are left out.
     *
     * <p>The most recent is the one decided last, since the children of a submission have no order of their own, and
     * a review asked for changes is decided again later. A review with no date counts as the oldest.</p>
     *
     * @param requirement the requirement to look up
     * @return the latest review deciding it; {@code null} while nobody has
     */
    @Nullable
    public Review findLatestDecisionOn(@NotNull final Requirement requirement)
    {
        return this.getReviews().stream()
            .filter(review -> review.isAbout(requirement))
            .filter(Review::isDecided)
            .max(Comparator.comparing(Review::getDecidedAt, Comparator.nullsFirst(Comparator.naturalOrder())))
            .orElse(null);
    }

    /**
     * The review a reviewer has open for a requirement: one they are writing, or one they asked for changes in. Their
     * next decision on the requirement goes there, so each reviewer keeps one review of it.
     *
     * @param reviewer the reviewer's user id
     * @param requirement the requirement reviewed
     * @return the review; {@code null} if they have none open
     */
    @Nullable
    public Review getOpenReview(@NotNull final String reviewer, @NotNull final Requirement requirement)
    {
        return this.getReviews().stream()
            .filter(review -> reviewer.equals(review.getReviewer()) && review.isAbout(requirement)
                && !review.isDecided())
            .findFirst()
            .orElse(null);
    }

    /**
     * The workflows running over this submission, held in the container the {@code wf:WorkflowAttachable} mixin
     * autocreates. Several may run at once.
     *
     * @return the workflow instances; empty if none has ever been started
     */
    @NotNull
    public List<WorkflowInstance> getWorkflowInstances()
    {
        // Type-checked: the node type accepts any child, and an unrelated node by that name would still adapt
        final WorkflowInstances container = this.getChild(WorkflowInstances.NODE_NAME,
            WorkflowInstances.RESOURCE_TYPE, WorkflowInstances.class);
        return container == null ? List.of() : container.getInstances();
    }

    /**
     * Whether this submission has been approved: it carries the {@code approved} lifecycle tag itself.
     *
     * @return {@code true} if approved; {@code false} also when the tags service is unavailable
     */
    public boolean isApproved()
    {
        final Taggable tags = this.as(Taggable.class);
        return tags != null && tags.hasOwnTag(APPROVED_TAG);
    }

    /**
     * Whether this submission is still being written: it carries the {@code draft} lifecycle tag itself. Whether its
     * submitter may change it is for {@link #isOpenToChanges()} to say.
     *
     * @return {@code true} while it is a draft; {@code false} also when the tags service is unavailable
     */
    public boolean isDraft()
    {
        final Taggable tags = this.as(Taggable.class);
        return tags != null && tags.hasOwnTag(DRAFT_TAG);
    }

    /**
     * Whether its submitter may change this submission now. This is the one place that decides which states of
     * the lifecycle allow changes; every check guarding a change asks it rather than reading the tags. A
     * submission is open to changes while it carries one of these {@code lifecycle} tags:
     * <ul>
     * <li>{@value #DRAFT_TAG}, from its creation until its team first submits it;</li>
     * <li>{@value #CHANGES_REQUESTED_TAG}, while the reviewers have sent it back for changes, until its team
     * sends it back to them.</li>
     * </ul>
     * A new state in which the team may edit again belongs in this list.
     *
     * @return {@code true} in any of those states; {@code false} in every other, and when the tags service is
     *         unavailable
     */
    public boolean isOpenToChanges()
    {
        final Taggable tags = this.as(Taggable.class);
        return tags != null && (tags.hasOwnTag(DRAFT_TAG) || tags.hasOwnTag(CHANGES_REQUESTED_TAG));
    }

    /**
     * Every kind of feedback on this submission: reviews, screenings and discussions.
     *
     * @return the feedback; empty if there is none
     */
    @NotNull
    public List<Feedback> getFeedback()
    {
        return this.getChildren(Feedback.RESOURCE_TYPE, Feedback.class);
    }

    /**
     * Every unresolved comment raised across all of this submission's feedback.
     *
     * @return the unresolved comments; empty if there are none
     */
    @NotNull
    public List<Comment> getUnresolvedComments()
    {
        return this.getFeedback().stream()
            .flatMap(feedback -> feedback.getUnresolvedComments().stream())
            .collect(Collectors.toList());
    }

    /**
     * The unresolved comments raised in binding feedback, which are the ones a decision waits on.
     *
     * @return the unresolved comments; empty if there are none
     */
    @NotNull
    public List<Comment> getUnresolvedBindingComments()
    {
        return this.getFeedback().stream()
            .filter(Feedback::isBinding)
            .flatMap(feedback -> feedback.getUnresolvedComments().stream())
            .collect(Collectors.toList());
    }

    /**
     * Whether a requirement, section or question is asked of this submission: its condition holds for it.
     *
     * @param item the requirement, section or question
     * @return {@code true} if its condition holds or it has none; {@code true} also when the condition service is
     *     unavailable
     */
    public boolean isApplicable(@NotNull final Conditionable item)
    {
        return this.conditionEvaluator == null || this.conditionEvaluator.applies(item, this);
    }

    /**
     * The options a question offers this submission: those whose condition holds, and, for a question limited to
     * another one's answer, none of that question's options which its answer did not pick. An option this
     * submission's answer already picked stays offered, since the answer keeps counting until it is changed; so does
     * an item of the question's catalogue retired since, listed after the others.
     *
     * <p>The options are those the question offers every submission ({@link Question#getOfferedOptions()}), its own
     * or those at its {@code optionsFrom} path, so a limit or a condition applies to either kind.</p>
     *
     * @param question a question of this submission's schema version
     * @return the options offered, in the order the question offers them; empty if it offers none
     */
    @NotNull
    public List<OfferedOption> getOfferedOptions(@NotNull final Question question)
    {
        final Predicate<String> withinLimit = this.withinLimitOf(question.getLimitedTo());
        final List<String> picked = this.getAnswersByQuestion().getOrDefault(question.getPath(), List.of());
        final List<OfferedOption> offered = question.getOfferedOptions().stream()
            .filter(option -> picked.contains(option.value())
                || this.isApplicable(option::condition) && withinLimit.test(option.value()))
            .collect(Collectors.toList());
        final Set<String> listed = offered.stream().map(OfferedOption::value).collect(Collectors.toSet());
        final Stream<OfferedOption> withdrawn = picked.stream()
            .filter(value -> !listed.contains(value))
            .map(question::findWithdrawnOption)
            .filter(Objects::nonNull);
        return Stream.concat(offered.stream(), withdrawn).collect(Collectors.toList());
    }

    /**
     * Which option values the answer to a limiting question lets through: the values it picked, and any value that
     * question does not offer.
     *
     * @param limitingPath the limiting question's path relative to the schema version; {@code null} for none
     * @return a test letting through every value when nothing limits them, or the limiting question does not resolve
     */
    private Predicate<String> withinLimitOf(@Nullable final String limitingPath)
    {
        final SchemaVersion version = limitingPath == null ? null : this.findSchemaVersion();
        final Question limiting =
            version == null ? null : version.getChild(limitingPath, Question.RESOURCE_TYPE, Question.class);
        if (limiting == null) {
            return value -> true;
        }
        final Set<String> limited =
            limiting.getOfferedOptions().stream().map(OfferedOption::value).collect(Collectors.toSet());
        final List<String> picked = this.getAnswersTo(limitingPath);
        return value -> !limited.contains(value) || picked.contains(value);
    }

    /**
     * What has been answered, by the path of the question each answer is for. An answer whose question no longer
     * resolves is left out. When two answers are for the same question, the first one holding
     * {@link Answer#getGivenValues() given values} wins.
     *
     * @return the values of each answer, as stored, by the absolute path of its question; an empty list for an answer
     *     holding no value; an empty map if the submission has no answers
     */
    @NotNull
    public Map<String, List<String>> getAnswersByQuestion()
    {
        final Map<String, Answer> chosen = new HashMap<>();
        for (final Answer answer : this.getAnswers()) {
            final Question question = answer.getQuestion();
            if (question != null) {
                chosen.merge(question.getPath(), answer, Submission::preferGiven);
            }
        }
        return chosen.entrySet().stream().collect(Collectors.toMap(Map.Entry::getKey,
            entry -> List.of(Objects.requireNonNullElse(entry.getValue().getValue(), new String[0]))));
    }

    private static Answer preferGiven(final Answer known, final Answer other)
    {
        return known.getGivenValues().isEmpty() && !other.getGivenValues().isEmpty() ? other : known;
    }

    /**
     * The values answering one question, named by its path within the schema version. That path stays the same in a
     * new version of the schema, and in a copy of it.
     *
     * @param questionPath the path of the question to read, relative to the schema version, such as
     *     {@code details/startDate}
     * @return the non-blank values of the answer as stored, such as {@code 2026-11-23} for a date; empty if the
     *     question is unanswered, the schema version has no question at that path, or this session cannot read the
     *     schema version
     */
    @NotNull
    public List<String> getAnswersTo(@NotNull final String questionPath)
    {
        final SchemaVersion version = this.findSchemaVersion();
        if (version == null) {
            return List.of();
        }
        return this.getAnswersByQuestion().getOrDefault(version.getPath() + "/" + questionPath, List.of()).stream()
            .filter(value -> !value.isBlank())
            .toList();
    }

    /**
     * The single value answering one question, for the questions that take one.
     *
     * @param questionPath the path of the question to read, relative to the schema version, such as
     *     {@code details/startDate}
     * @return the first non-blank value stored in the answer; {@code null} if the question is unanswered, the schema
     *     version has no question at that path, or this session cannot read the schema version
     */
    @Nullable
    public String getAnswerTo(@NotNull final String questionPath)
    {
        return this.getAnswersTo(questionPath).stream().findFirst().orElse(null);
    }
}
