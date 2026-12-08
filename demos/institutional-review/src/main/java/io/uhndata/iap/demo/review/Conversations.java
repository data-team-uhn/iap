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
package io.uhndata.iap.demo.review;

import java.security.Principal;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.security.AccessControlManager;
import javax.jcr.security.AccessControlPolicy;
import javax.jcr.security.AccessControlPolicyIterator;
import javax.jcr.security.Privilege;

import org.apache.jackrabbit.api.JackrabbitSession;
import org.apache.jackrabbit.api.security.JackrabbitAccessControlList;
import org.apache.jackrabbit.api.security.user.Authorizable;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;

import io.uhndata.iap.schemas.models.ApprovalRequirement;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;

/**
 * PRETOTYPE. The conversations about a submission, kept under it as {@code conversations}: one lane for each
 * audience, the study team with its reviewers, one reviewer group, or every reviewer, so that who reads a conversation
 * is where it is kept. A reviewer group's points reach the study team when the group sends them: each becomes a
 * thread with the team, its first message the point as it was sent, in the group's next round. The team's answers
 * are held until the team sends them, and so is a group's follow-up until the group sends again.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class Conversations
{
    static final String TEAM_LANE = "team";

    static final String GROUP_LANE = "group";

    static final String REVIEWERS_LANE = "reviewers";

    static final String TEXT_PROPERTY = "text";

    static final String AUTHOR_PROPERTY = "author";

    static final String HELD_PROPERTY = "held";

    static final String SENT_AT = "sentAt";

    static final String ROUND_PROPERTY = "round";

    static final String ORIGIN_PROPERTY = "origin";

    static final String OWNER_PROPERTY = "owner";

    /** Which side of a thread with the study team wrote a message: {@link #TEAM_SIDE} or {@link #REVIEWERS_SIDE}. */
    static final String SIDE_PROPERTY = "side";

    static final String TEAM_SIDE = "team";

    static final String REVIEWERS_SIDE = "reviewers";

    /** Who started a thread with the study team, when the team did. */
    static final String RAISED_BY = "raisedBy";

    /** A message of the study team asking the reviewers something, which goes at once. */
    static final String QUESTION_PROPERTY = "question";

    private static final String CONVERSATIONS_NODE = "conversations";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String THREAD_TYPE = "sub/Thread";

    private static final String MESSAGE_TYPE = "sub/Message";

    private static final String ASKED_PROPERTY = "asked";

    private Conversations()
    {
    }

    /**
     * The lane of an audience, made the first time it is asked for.
     *
     * @param submission the submission the conversations are about
     * @param audience {@link #TEAM_LANE}, {@link #GROUP_LANE} or {@link #REVIEWERS_LANE}
     * @param group the reviewer group of a {@link #GROUP_LANE} lane, by principal name
     * @return the lane
     * @throws PersistenceException when it cannot be made
     */
    static Resource lane(final Resource submission, final String audience, final String group)
        throws PersistenceException
    {
        final ResourceResolver resolver = submission.getResourceResolver();
        Resource conversations = submission.getChild(CONVERSATIONS_NODE);
        if (conversations == null) {
            conversations = resolver.create(submission, CONVERSATIONS_NODE, Map.of(PRIMARY_TYPE, "sub:Conversations"));
        }
        final String name = GROUP_LANE.equals(audience) ? GROUP_LANE + "-" + group : audience;
        final Resource existing = conversations.getChild(name);
        if (existing != null) {
            return existing;
        }
        final Map<String, Object> properties = new HashMap<>(Map.of(PRIMARY_TYPE, "sub:Lane", "audience", audience));
        if (GROUP_LANE.equals(audience)) {
            properties.put(GROUP_LANE, group);
        }
        final Resource lane = resolver.create(conversations, name, properties);
        if (!TEAM_LANE.equals(audience)) {
            close(submission, lane, GROUP_LANE.equals(audience) ? List.of(group) : reviewerGroups(submission));
        }
        return lane;
    }

    // A lane among reviewers is theirs alone: closed to everyone, the study team's author named too, as what they were
    // let read is granted to them by name, which outweighs any group's denial; then open to its reviewer groups
    private static void close(final Resource submission, final Resource lane, final List<String> readers)
        throws PersistenceException
    {
        final Session session = submission.getResourceResolver().adaptTo(Session.class);
        if (!(session instanceof final JackrabbitSession jackrabbit)) {
            throw new PersistenceException("The repository cannot be asked who its users are");
        }
        try {
            final AccessControlManager manager = session.getAccessControlManager();
            final JackrabbitAccessControlList acl = listFor(manager, lane.getPath());
            final Privilege[] read = new Privilege[] { manager.privilegeFromName(Privilege.JCR_READ) };
            acl.addEntry(jackrabbit.getPrincipalManager().getEveryone(), read, false);
            final String author = submission.getValueMap().get("createdBy", String.class);
            final Principal team = author == null ? null : principalOf(jackrabbit, author);
            if (team != null) {
                acl.addEntry(team, read, false);
            }
            for (final String reader : readers) {
                final Principal principal = principalOf(jackrabbit, reader);
                if (principal != null) {
                    acl.addEntry(principal, read, true);
                }
            }
            manager.setPolicy(lane.getPath(), acl);
        } catch (final RepositoryException e) {
            throw new PersistenceException("Could not close the lane " + lane.getPath(), e);
        }
    }

    // A node's access list, the one it has or the first it can take
    private static JackrabbitAccessControlList listFor(final AccessControlManager manager, final String path)
        throws RepositoryException
    {
        for (final AccessControlPolicy policy : manager.getPolicies(path)) {
            if (policy instanceof final JackrabbitAccessControlList acl) {
                return acl;
            }
        }
        final AccessControlPolicyIterator applicable = manager.getApplicablePolicies(path);
        while (applicable.hasNext()) {
            if (applicable.nextAccessControlPolicy() instanceof final JackrabbitAccessControlList acl) {
                return acl;
            }
        }
        throw new RepositoryException("The node at " + path + " cannot hold an access list");
    }

    private static Principal principalOf(final JackrabbitSession session, final String name)
        throws RepositoryException
    {
        final Authorizable authorizable = session.getUserManager().getAuthorizable(name);
        return authorizable == null ? session.getPrincipalManager().getPrincipal(name) : authorizable.getPrincipal();
    }

    // Every reviewer group the submission's schema version asks an approval of
    private static List<String> reviewerGroups(final Resource submission)
    {
        final Submission model = Objects.requireNonNull(submission.adaptTo(Submission.class), "A submission");
        return model.getSchemaVersion().getApprovalRequirements().stream()
            .map(ApprovalRequirement::getApproverGroup).filter(Objects::nonNull).distinct().toList();
    }

    /**
     * Starts a thread in a lane, with its first message.
     *
     * @param lane where the thread is kept
     * @param author who starts it, by user id
     * @param text its first message
     * @param properties what else the thread keeps, such as its owner or subjects
     * @return the thread
     * @throws PersistenceException when it cannot be written
     */
    static Resource start(final Resource lane, final String author, final String text,
        final Map<String, Object> properties) throws PersistenceException
    {
        return start(lane, author, text, properties, Map.of(SIDE_PROPERTY, REVIEWERS_SIDE));
    }

    /**
     * Starts a thread in a lane, its first message as given.
     *
     * @param lane where the thread is kept
     * @param author who starts it, by user id
     * @param text its first message
     * @param properties what else the thread keeps
     * @param first what else its first message keeps, such as its side
     * @return the thread
     * @throws PersistenceException when it cannot be written
     */
    static Resource start(final Resource lane, final String author, final String text,
        final Map<String, Object> properties, final Map<String, Object> first) throws PersistenceException
    {
        final Map<String, Object> fields = new HashMap<>(properties);
        fields.put(PRIMARY_TYPE, "sub:Thread");
        fields.put(AUTHOR_PROPERTY, author);
        final Resource thread = lane.getResourceResolver().create(lane, name("thread"), fields);
        message(thread, author, text, first);
        return thread;
    }

    /**
     * The reviewer groups a submission's schema version asks approvals of.
     *
     * @param submission the submission
     * @return the groups, by principal name
     */
    static List<String> groupsOf(final Resource submission)
    {
        return reviewerGroups(submission);
    }

    /**
     * Adds a message to a thread.
     *
     * @param thread the thread
     * @param author who writes it, by user id
     * @param text what it says
     * @param properties what else it keeps, such as its side and whether it is held
     * @return the message
     * @throws PersistenceException when it cannot be written
     */
    static Resource message(final Resource thread, final String author, final String text,
        final Map<String, Object> properties) throws PersistenceException
    {
        final Map<String, Object> fields = new HashMap<>(properties);
        fields.put(PRIMARY_TYPE, "sub:Message");
        fields.put(AUTHOR_PROPERTY, author);
        fields.put(TEXT_PROPERTY, text);
        return thread.getResourceResolver().create(thread, name("message"), fields);
    }

    /**
     * The thread with the study team that a reviewer's point became, if it was sent.
     *
     * @param submission the submission
     * @param point the point, by path
     * @return the thread, or {@code null} while the point was not sent
     */
    static Resource sentAs(final Resource submission, final String point)
    {
        final Resource team = teamLane(submission);
        if (team == null) {
            return null;
        }
        for (final Resource thread : team.getChildren()) {
            if (point.equals(thread.getValueMap().get(ORIGIN_PROPERTY, String.class))) {
                return thread;
            }
        }
        return null;
    }

    /**
     * The messages of a thread, oldest first.
     *
     * @param thread the thread
     * @return its messages
     */
    static List<Resource> messages(final Resource thread)
    {
        final List<Resource> found = new ArrayList<>();
        for (final Resource child : thread.getChildren()) {
            if (MESSAGE_TYPE.equals(child.getResourceType())) {
                found.add(child);
            }
        }
        return found;
    }

    /**
     * Sends a reviewer's point to the study team at once, as a question asked while the study stays in review.
     *
     * @param submission the submission
     * @param point the point
     * @throws PersistenceException when it cannot be written
     */
    static void ask(final Resource submission, final Resource point) throws PersistenceException
    {
        if (sentAs(submission, point.getPath()) == null) {
            final String owner = ownerOf(point);
            publish(submission, point, owner, nextRound(submission, owner), true);
        }
    }

    /**
     * Sends a reviewer group's points to the study team, as the group sends the study back: each point of the group's
     * reviews not left out, resolved or sent already becomes a thread with the team, in the group's next round, and
     * the group's follow-ups held since its last round go with them.
     *
     * @param submission the submission
     * @param owner the reviewer group, by principal name
     * @return the round
     * @throws PersistenceException when they cannot be written
     */
    static long send(final Resource submission, final String owner) throws PersistenceException
    {
        final long round = nextRound(submission, owner);
        for (final Resource review : submission.getChildren()) {
            if (!"sub/Review".equals(review.getResourceType())
                || !owner.equals(review.getValueMap().get(GROUP_LANE, String.class))) {
                continue;
            }
            for (final Resource point : review.getChildren()) {
                if (isSendable(point) && sentAs(submission, point.getPath()) == null) {
                    publish(submission, point, owner, round, false);
                }
            }
        }
        release(submission, owner, false, round);
        return round;
    }

    /**
     * Sends what one side held in a reviewer group's threads with the study team: the team's answers, as the team
     * sends the study back into review, or the group's follow-ups, as the group sends its round.
     *
     * @param submission the submission
     * @param owner the reviewer group, by principal name
     * @param team whether to send the team's messages, rather than the group's
     * @param round the round they go in
     * @throws PersistenceException when they cannot be written
     */
    static void release(final Resource submission, final String owner, final boolean team, final long round)
        throws PersistenceException
    {
        final Resource lane = teamLane(submission);
        if (lane == null) {
            return;
        }
        final Calendar now = Calendar.getInstance();
        final String side = team ? TEAM_SIDE : REVIEWERS_SIDE;
        for (final Resource thread : lane.getChildren()) {
            if (!owner.equals(thread.getValueMap().get(OWNER_PROPERTY, String.class))) {
                continue;
            }
            for (final Resource message : messages(thread)) {
                final var values = message.getValueMap();
                if (values.get(HELD_PROPERTY, false) && side.equals(values.get(SIDE_PROPERTY, REVIEWERS_SIDE))) {
                    final ModifiableValueMap writable = writable(message);
                    writable.remove(HELD_PROPERTY);
                    writable.put(SENT_AT, now);
                    writable.put(ROUND_PROPERTY, round);
                }
            }
        }
    }

    /**
     * Whether what is written in a thread with the study team goes at once rather than with its side's next round:
     * in a question asked while the study stays in review, in one the team started, or in answer to a question the
     * team just asked.
     *
     * @param thread a thread with the study team
     * @return {@code true} when it goes at once
     */
    static boolean isImmediate(final Resource thread)
    {
        final var values = thread.getValueMap();
        if (values.get(ASKED_PROPERTY, false) || TEAM_SIDE.equals(values.get(RAISED_BY, String.class))) {
            return true;
        }
        final List<Resource> all = messages(thread);
        final var last = all.isEmpty() ? null : all.get(all.size() - 1).getValueMap();
        return last != null && TEAM_SIDE.equals(last.get(SIDE_PROPERTY, String.class))
            && last.get(QUESTION_PROPERTY, false);
    }

    /**
     * Records when someone last read a thread.
     *
     * @param thread the thread
     * @param reader who read it, by user id
     * @throws PersistenceException when it cannot be written
     */
    static void read(final Resource thread, final String reader) throws PersistenceException
    {
        Resource reads = thread.getChild("reads");
        if (reads == null) {
            reads = thread.getResourceResolver().create(thread, "reads", Map.of(PRIMARY_TYPE, "nt:unstructured"));
        }
        writable(reads).put(reader, Calendar.getInstance());
    }

    /**
     * Whether a resource is a thread.
     *
     * @param resource any resource
     * @return {@code true} for a thread
     */
    static boolean isThread(final Resource resource)
    {
        return resource != null && THREAD_TYPE.equals(resource.getResourceType());
    }

    /**
     * Whether a resource is a message.
     *
     * @param resource any resource
     * @return {@code true} for a message
     */
    static boolean isMessage(final Resource resource)
    {
        return resource != null && MESSAGE_TYPE.equals(resource.getResourceType());
    }

    /**
     * The audience of the lane a thread is in.
     *
     * @param thread the thread
     * @return {@link #TEAM_LANE}, {@link #GROUP_LANE} or {@link #REVIEWERS_LANE}
     */
    static String audienceOf(final Resource thread)
    {
        final Resource lane = thread.getParent();
        return lane == null ? "" : lane.getValueMap().get("audience", "");
    }

    /**
     * The reviewer group whose approval a requirement is, as the submission's schema version names it.
     *
     * @param submission the submission
     * @param requirement the approval requirement's name, e.g. {@code reb}
     * @return the group, by principal name
     * @throws WorkflowDefinitionException when the schema version asks no such approval
     */
    static String groupOf(final Resource submission, final String requirement) throws WorkflowDefinitionException
    {
        final Submission model = Objects.requireNonNull(submission.adaptTo(Submission.class), "A submission");
        return model.getSchemaVersion().getApprovalRequirements().stream()
            .filter(candidate -> candidate.getName().equals(requirement))
            .map(ApprovalRequirement::getApproverGroup)
            .findFirst()
            .orElseThrow(() -> new WorkflowDefinitionException("The submission's schema version asks no approval "
                + requirement));
    }

    static ModifiableValueMap writable(final Resource resource)
    {
        return Objects.requireNonNull(resource.adaptTo(ModifiableValueMap.class), "The engine can write here");
    }

    private static Resource teamLane(final Resource submission)
    {
        final Resource conversations = submission.getChild(CONVERSATIONS_NODE);
        return conversations == null ? null : conversations.getChild(TEAM_LANE);
    }

    // A point of a review its group sends: not the letter with a decision, and neither left out nor resolved
    private static boolean isSendable(final Resource point)
    {
        final var values = point.getValueMap();
        return "sub/Comment".equals(point.getResourceType()) && !values.containsKey("decision")
            && !values.containsKey("leftOutBy") && !values.containsKey("resolvedBy");
    }

    // The group whose review a point is in
    private static String ownerOf(final Resource point)
    {
        final Resource review = point.getParent();
        return review == null ? "" : review.getValueMap().get(GROUP_LANE, "");
    }

    /**
     * The round a group last sent, which the study team's answers to it go in.
     *
     * @param submission the submission
     * @param owner the reviewer group, by principal name
     * @return the round, 0 before the group sent anything
     */
    static long currentRound(final Resource submission, final String owner)
    {
        return nextRound(submission, owner) - 1;
    }

    // The round a group's next send goes in: one past the last it sent, a question asked meanwhile going with it
    private static long nextRound(final Resource submission, final String owner)
    {
        final Resource lane = teamLane(submission);
        long last = 0;
        if (lane != null) {
            for (final Resource thread : lane.getChildren()) {
                final var values = thread.getValueMap();
                if (owner.equals(values.get(OWNER_PROPERTY, String.class)) && !values.get(ASKED_PROPERTY, false)) {
                    last = Math.max(last, values.get(ROUND_PROPERTY, 0L));
                }
            }
        }
        return last + 1;
    }

    // A point becomes a thread with the team: what it is about, how it is tagged, and its words as they stand now,
    // which stay as they were sent
    private static void publish(final Resource submission, final Resource point, final String owner, final long round,
        final boolean asked) throws PersistenceException
    {
        final var values = point.getValueMap();
        final Map<String, Object> properties = new HashMap<>(Map.of(OWNER_PROPERTY, owner,
            ORIGIN_PROPERTY, point.getPath(), ROUND_PROPERTY, round));
        final String[] subjects = values.get("subjects", String[].class);
        if (subjects != null) {
            properties.put("subjects", subjects);
        }
        for (final String kept : List.of("topic", "citation", "standard")) {
            final String value = values.get(kept, String.class);
            if (value != null) {
                properties.put(kept, value);
            }
        }
        if (asked) {
            properties.put(ASKED_PROPERTY, true);
        }
        final Resource thread = start(lane(submission, TEAM_LANE, null), values.get(AUTHOR_PROPERTY, ""),
            wording(point), properties);
        writable(messages(thread).get(0)).put(SENT_AT, Calendar.getInstance());
        writable(messages(thread).get(0)).put(ROUND_PROPERTY, round);
        final Taggable from = point.adaptTo(Taggable.class);
        final Taggable to = thread.adaptTo(Taggable.class);
        if (from != null && to != null) {
            for (final String tag : from.getTags()) {
                to.tag(tag, false);
            }
        }
        copyPassage(point, thread);
    }

    // The passage a point is about, which its thread is about too
    private static void copyPassage(final Resource point, final Resource thread) throws PersistenceException
    {
        final Resource context = point.getChild("context");
        if (context == null) {
            return;
        }
        final Map<String, Object> passage = new HashMap<>(Map.of(PRIMARY_TYPE, "sub:Context"));
        for (final String field : List.of("quote", "prefix", "suffix", "page", "source")) {
            final Object value = context.getValueMap().get(field);
            if (value != null) {
                passage.put(field, value);
            }
        }
        thread.getResourceResolver().create(thread, "context", passage);
    }

    // A point's words as its letter shows them: the Chair's latest rewording since its author last changed it, if any
    private static String wording(final Resource point)
    {
        final var values = point.getValueMap();
        final Calendar edited = values.get("editedAt", Calendar.class);
        final Calendar since = edited != null ? edited : values.get("jcr:created", Calendar.class);
        String text = values.get(TEXT_PROPERTY, "");
        Calendar latest = null;
        for (final Resource reply : point.getChildren()) {
            final var replyValues = reply.getValueMap();
            final Calendar at = replyValues.get("jcr:created", Calendar.class);
            if (replyValues.get("reword", false) && isLater(at, since) && isLater(at, latest)) {
                latest = at;
                text = replyValues.get(TEXT_PROPERTY, text);
            }
        }
        return text;
    }

    // Whether a moment is known and not before another, which counts as earlier when not known
    private static boolean isLater(final Calendar at, final Calendar than)
    {
        return at != null && (than == null || !at.before(than));
    }

    private static String name(final String prefix)
    {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
