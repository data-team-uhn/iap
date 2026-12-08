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

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.NotAuthorizedException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. What a reviewer writes on a submission, as one event: an issue for the study team, in the reviewer's open
 * review, tagged with its {@code severity} and its {@code nature}, a question or a required change; or a comment, in
 * the submission's discussion, read by whom its {@code visibility} says: {@code private}, its writer alone,
 * {@code group}, the writer's reviewer group, as the payload's {@code group} names it, {@code people}, the reviewers
 * and groups its {@code audience} names, or {@code reviewers}, all of them. The payload's
 * {@code kind} says which, {@code text} what it says, {@code subjects} the answers or documents it is about, by UUID,
 * and {@code source}, {@code quote}, {@code prefix}, {@code suffix} and {@code page} the passage it points at, when it
 * points at one. With {@code replyTo} naming a comment, it is a reply to it instead, PRETOTYPE: with {@code reword}, a
 * wording suggested for a colleague's issue, which their group's letter then uses; with {@code followUp}, what the
 * group asks next of a point the study team answered, which keeps the answer it follows and takes it off the point,
 * for the team to answer again in the next letter; with {@code edit} naming one of
 * the writer's own comments, it changes that comment's text, severity and nature; with {@code remove}, it removes it.
 * An issue made from an AI pre-review comment names it as {@code from}; with {@code dismiss} naming one, the reviewer
 * sets it aside, and it is recorded on the AI comment, in {@code dismissedBy}, since another reviewer may still want
 * it; with {@code undismiss}, the reviewer takes it back; the same goes for what the AI read of an answer that the
 * protocol contradicts. With {@code resolve}, a shared comment, any issue of the group, or the reviewer's own private
 * comment, is
 * marked resolved, for everyone, with who and when; {@code unresolve} reopens it. PRETOTYPE: with {@code leaveOut},
 * any issue of the group is left out of its letter, with who and when; {@code putBack} puts it back. Editing a
 * comment's text records when, {@code editedAt}, for the letter to tell it from a wording suggested before. Editing
 * a comment can change its
 * {@code visibility} and {@code audience} too. An issue is filed under the risk
 * {@code topic} names, by path, when it names one; editing it with an empty one unfiles it. An issue keeps the policy
 * it rests on, {@code citation}, which an edit changes or, empty, removes, and the REB's standard question it was
 * raised from, {@code standard}, by path. The reviewer group the issues are raised for, {@code group}, is kept on the
 * review, and so are the risks the reviewer has considered: {@code consider} or {@code unconsider} naming one marks
 * it, or unmarks it, and the paragraph they add to their letter after its points, {@code letterRemarks}. PRETOTYPE:
 * with {@code ask} naming them, the reviewer's own questions go to the study team while the study stays in review,
 * each stamped with when, in {@code askedAt}, for the team to answer as it answers the points it is sent back with.
 *
 * <p>A comment is not kept from its unintended readers by an access rule yet: the pages only show each reviewer those
 * its visibility lets them read.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class ReviewCommentHandler implements ServiceTaskHandler
{
    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String TEXT_PROPERTY = "text";

    private static final String AUTHOR_PROPERTY = "author";

    private static final String DISMISSED_PROPERTY = "dismissedBy";

    private static final String TOPIC_PROPERTY = "topic";

    private static final String ISSUE_KIND = "issue";

    private static final String COMMENT_KIND = "comment";

    private static final String VISIBILITY_PROPERTY = "visibility";

    private static final String AUDIENCE_PROPERTY = "audience";

    private static final String PRIVATE_VISIBILITY = "private";

    private static final String GROUP_PROPERTY = "group";

    private static final String PEOPLE_VISIBILITY = "people";

    private static final Set<String> ALLOWED_VISIBILITIES = Set.of(PRIVATE_VISIBILITY, GROUP_PROPERTY,
        PEOPLE_VISIBILITY,
        "reviewers");

    private static final String SEVERITY_FIELD = "severity";

    private static final String NATURE_FIELD = "nature";

    private static final String CONSIDERED_PROPERTY = "considered";

    private static final String CITATION_PROPERTY = "citation";

    private static final String REMARKS_PROPERTY = "letterRemarks";

    private static final String STANDARD_PROPERTY = "standard";

    private static final String TAGS_PROPERTY = "tags";

    private static final String QUESTION_TAG = "question";

    /** PRETOTYPE: who a conversation tells, without changing who reads it. */
    private static final String MENTIONS_PROPERTY = "mentions";

    /** PRETOTYPE: when a question was asked of the study team, without sending the study back. */
    private static final String ASKED_PROPERTY = "askedAt";

    /** PRETOTYPE: who changed an issue they did not write, the Chair. */
    private static final String CHANGED_BY = "changedBy";

    @Override
    public String getName()
    {
        return "reviewComment";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final String actor = context.getActor();
        if (considering(context, submission, actor) || remarking(context, submission, actor)
            || settling(context, submission, actor) || asking(context, submission, actor)) {
            return;
        }
        if (reading(context, submission, actor)) {
            return;
        }
        final String removed = Payloads.text(context.getEvent(), "remove");
        if (removed != null) {
            submission.getResourceResolver().delete(ownComment(submission, removed, actor));
            return;
        }
        final String text = Payloads.requireText(context.getEvent(), TEXT_PROPERTY, "Say something");
        final String edited = Payloads.text(context.getEvent(), "edit");
        final String replyTo = Payloads.text(context.getEvent(), "replyTo");
        if (edited != null) {
            editing(context, submission, edited, actor, text);
        } else if (replyTo != null) {
            reply(context, submission, within(submission, replyTo), actor, text);
        } else {
            write(context, submission, actor, text);
        }
    }

    // PRETOTYPE: a conversation the reviewer read, with read naming it
    private static boolean reading(final WorkflowTaskContext context, final Resource submission, final String actor)
        throws WorkflowException, PersistenceException
    {
        final String read = Payloads.text(context.getEvent(), "read");
        if (read == null) {
            return false;
        }
        final Resource thread = within(submission, read);
        if (!Conversations.isThread(thread)) {
            throw new InvalidPayloadException("Only a conversation is read, not " + read);
        }
        Conversations.read(thread, actor);
        return true;
    }

    // What edit names, changed: a conversation's first words or a message, by its author; an issue, by its own rules
    private static void editing(final WorkflowTaskContext context, final Resource submission, final String edited,
        final String actor, final String text) throws WorkflowException, PersistenceException
    {
        final Resource target = within(submission, edited);
        if (Conversations.isThread(target)) {
            editThread(context, submission, ownComment(submission, edited, actor), text);
        } else if (Conversations.isMessage(target)) {
            editMessage(ownComment(submission, edited, actor), text);
        } else {
            edit(context, editable(submission, edited, actor), text);
        }
    }

    // A risk the reviewer marks as considered, or no longer, with consider or unconsider naming it: kept on their
    // review, made if they have none yet, as their progress through their group's risks
    private static boolean considering(final WorkflowTaskContext context, final Resource submission, final String actor)
        throws WorkflowException, PersistenceException
    {
        final String consider = Payloads.text(context.getEvent(), "consider");
        final String unconsider = Payloads.text(context.getEvent(), "unconsider");
        if (consider == null && unconsider == null) {
            return false;
        }
        final Resource review = holder(submission, ISSUE_KIND, actor);
        keepGroup(context, review);
        final ModifiableValueMap values = writable(review);
        final List<String> considered = new ArrayList<>(Arrays.asList(values.get(CONSIDERED_PROPERTY, new String[0])));
        if (consider != null && !considered.contains(consider)) {
            considered.add(topic(submission, consider));
        }
        if (unconsider != null) {
            considered.remove(unconsider);
        }
        values.put(CONSIDERED_PROPERTY, considered.toArray(String[]::new));
        return true;
    }

    // An AI comment set aside or taken back, with dismiss or undismiss; a note resolved or reopened, with resolve or
    // unresolve
    private static boolean settling(final WorkflowTaskContext context, final Resource submission, final String actor)
        throws WorkflowException
    {
        final String dismissed = Payloads.text(context.getEvent(), "dismiss");
        final String undismissed = Payloads.text(context.getEvent(), "undismiss");
        if (dismissed != null || undismissed != null) {
            dismiss(within(submission, dismissed != null ? dismissed : undismissed), actor, dismissed != null);
            return true;
        }
        final String resolved = Payloads.text(context.getEvent(), "resolve");
        final String reopened = Payloads.text(context.getEvent(), "unresolve");
        if (resolved != null || reopened != null) {
            resolve(submission, resolved != null ? resolved : reopened, actor, resolved != null);
            return true;
        }
        return leavingOut(context, submission, actor);
    }

    // PRETOTYPE: any issue of the group left out of its letter, with leaveOut, by whom and when, or put back, with
    // putBack. Whose group the issue is is not checked here: only the group's screens offer it
    private static boolean leavingOut(final WorkflowTaskContext context, final Resource submission, final String actor)
        throws WorkflowException
    {
        final String leftOut = Payloads.text(context.getEvent(), "leaveOut");
        final String putBack = Payloads.text(context.getEvent(), "putBack");
        if (leftOut == null && putBack == null) {
            return false;
        }
        final ModifiableValueMap values = writable(within(submission, leftOut != null ? leftOut : putBack));
        if (leftOut != null) {
            values.put("leftOutBy", actor);
            values.put("leftOutAt", Calendar.getInstance());
        } else {
            values.remove("leftOutBy");
            values.remove("leftOutAt");
        }
        return true;
    }

    // PRETOTYPE: the group's questions asked of the study team, by any of its reviewers, with ask naming them, each
    // once; only a question, which the team can answer without changing the submission. Whose group the question is
    // is not checked here: only the group's screens offer it
    private static boolean asking(final WorkflowTaskContext context, final Resource submission, final String actor)
        throws WorkflowException, PersistenceException
    {
        final Object named = context.getEvent().get("ask");
        if (named == null) {
            return false;
        }
        final String[] paths = named instanceof final String[] many ? many : new String[] { named.toString() };
        for (final String path : paths) {
            final ModifiableValueMap values = writable(within(submission, path));
            if (!Arrays.asList(values.get(TAGS_PROPERTY, new String[0])).contains(QUESTION_TAG)) {
                throw new InvalidPayloadException("Only a question is asked of the study team, not " + path);
            }
            if (!values.containsKey(ASKED_PROPERTY)) {
                values.put(ASKED_PROPERTY, Calendar.getInstance());
            }
            Conversations.ask(submission, within(submission, path));
        }
        return true;
    }

    // PRETOTYPE: a paragraph the reviewer adds to their letter after its points, with letterRemarks; empty removes it.
    // Kept on their review, made if they have none yet.
    private static boolean remarking(final WorkflowTaskContext context, final Resource submission, final String actor)
        throws WorkflowException, PersistenceException
    {
        if (!context.getEvent().getPayload().containsKey(REMARKS_PROPERTY)) {
            return false;
        }
        final String remarks = Payloads.text(context.getEvent(), REMARKS_PROPERTY);
        final ModifiableValueMap values = writable(holder(submission, ISSUE_KIND, actor));
        if (remarks == null) {
            values.remove(REMARKS_PROPERTY);
        } else {
            values.put(REMARKS_PROPERTY, remarks);
        }
        return true;
    }

    private static ModifiableValueMap writable(final Resource resource)
    {
        return Objects.requireNonNull(resource.adaptTo(ModifiableValueMap.class), "The engine can write here");
    }

    // Sets an AI comment aside for the reviewer, or takes it back
    private static void dismiss(final Resource comment, final String actor, final boolean aside)
    {
        final ModifiableValueMap values = writable(comment);
        final List<String> by = new ArrayList<>(Arrays.asList(values.get(DISMISSED_PROPERTY, new String[0])));
        by.remove(actor);
        if (aside) {
            by.add(actor);
        }
        values.put(DISMISSED_PROPERTY, by.toArray(String[]::new));
    }

    // A reply: in a conversation, a message, which in a thread with the study team waits for the group's next send,
    // unless the thread is a question asked while the study stays in review; on a point the study team was sent, a
    // follow-up the same way, in its thread; on a point not sent yet, a reply kept on the point among its reviewers
    private static void reply(final WorkflowTaskContext context, final Resource submission, final Resource target,
        final String actor, final String text) throws WorkflowException, PersistenceException
    {
        final boolean followUp = "true".equals(Payloads.text(context.getEvent(), "followUp"));
        final Resource thread = threadOf(submission, target, followUp);
        if (thread != null) {
            Conversations.message(thread, actor, text, messageProperties(thread));
            return;
        }
        final Map<String, Object> reply = new HashMap<>(Map.of(PRIMARY_TYPE, "sub:Reply", TEXT_PROPERTY, text,
            AUTHOR_PROPERTY, actor));
        if ("true".equals(Payloads.text(context.getEvent(), "reword"))) {
            reply.put("reword", true);
        }
        submission.getResourceResolver().create(target, name("reply"), reply);
    }

    // The conversation a reply goes in: the one replied to, or, for a follow-up, the one its point was sent as;
    // none for a reply kept on a point among its reviewers. What goes in one with the study team has to say so
    private static Resource threadOf(final Resource submission, final Resource target, final boolean followUp)
        throws InvalidPayloadException
    {
        final Resource thread = Conversations.isThread(target) ? target
            : followUp ? Conversations.sentAs(submission, target.getPath()) : null;
        if (followUp && thread == null) {
            throw new InvalidPayloadException("Only a point sent to the study team is followed up, not "
                + target.getPath());
        }
        if (thread != null && !followUp && Conversations.TEAM_LANE.equals(Conversations.audienceOf(thread))) {
            throw new InvalidPayloadException("A reply in a conversation with the study team goes to the team");
        }
        return thread;
    }

    // A reviewer's message: with the study team, held for the group's next send unless it goes at once
    private static Map<String, Object> messageProperties(final Resource thread)
    {
        final Map<String, Object> properties = new HashMap<>(Map.of(Conversations.SIDE_PROPERTY,
            Conversations.REVIEWERS_SIDE));
        if (Conversations.TEAM_LANE.equals(Conversations.audienceOf(thread))) {
            if (Conversations.isImmediate(thread)) {
                properties.put(Conversations.SENT_AT, Calendar.getInstance());
                properties.put(Conversations.ROUND_PROPERTY,
                    thread.getValueMap().get(Conversations.ROUND_PROPERTY, 0L));
            } else {
                properties.put(Conversations.HELD_PROPERTY, true);
            }
        }
        return properties;
    }

    // PRETOTYPE: a conversation's first words changed by its author, and, among the reviewers, who reads it: moved to
    // the lane of its new audience
    private static void editThread(final WorkflowTaskContext context, final Resource submission,
        final Resource thread, final String text) throws WorkflowException, PersistenceException
    {
        editMessage(Conversations.messages(thread).get(0), text);
        final String visibility = Payloads.text(context.getEvent(), VISIBILITY_PROPERTY);
        if (visibility == null || Conversations.TEAM_LANE.equals(Conversations.audienceOf(thread))) {
            return;
        }
        final Resource lane = lane(context, submission, visibility);
        final ModifiableValueMap values = writable(thread);
        final List<String> mentions = values(context, AUDIENCE_PROPERTY);
        if (PEOPLE_VISIBILITY.equals(visibility)) {
            values.put(MENTIONS_PROPERTY, mentions.toArray(String[]::new));
        } else {
            values.remove(MENTIONS_PROPERTY);
        }
        if (!lane.getPath().equals(Objects.requireNonNull(thread.getParent(), "A lane").getPath())) {
            submission.getResourceResolver().move(thread.getPath(), lane.getPath());
        }
    }

    private static void editMessage(final Resource message, final String text)
    {
        final ModifiableValueMap values = writable(message);
        if (!text.equals(values.get(TEXT_PROPERTY, String.class))) {
            values.put("editedAt", Calendar.getInstance());
        }
        values.put(TEXT_PROPERTY, text);
    }

    // PRETOTYPE: marks a note resolved, or reopens it: a shared comment, or any issue of the group, anyone's to
    // resolve, as the reviewers' between them; a private comment only its author's
    private static void resolve(final Resource submission, final String path, final String actor, final boolean done)
        throws WorkflowException
    {
        final Resource comment = within(submission, path);
        if (Conversations.isThread(comment)) {
            settle(comment, actor, done);
            return;
        }
        final Resource sent = Conversations.sentAs(submission, comment.getPath());
        if (sent != null) {
            settle(sent, actor, done);
        }
        final Resource parent = comment.getParent();
        final boolean shared = parent != null && ("sub/Review".equals(parent.getResourceType())
            || "sub/Discussion".equals(parent.getResourceType())
            && !PRIVATE_VISIBILITY.equals(comment.getValueMap().get(VISIBILITY_PROPERTY, PRIVATE_VISIBILITY)));
        final ModifiableValueMap values = writable(shared ? comment : ownComment(submission, path, actor));
        if (done) {
            values.put("resolvedBy", actor);
            values.put("resolvedAt", Calendar.getInstance());
        } else {
            values.remove("resolvedBy");
            values.remove("resolvedAt");
        }
    }

    // A conversation resolved, or reopened
    private static void settle(final Resource thread, final String actor, final boolean done)
    {
        final ModifiableValueMap values = writable(thread);
        values.put("state", done ? "resolved" : "open");
        if (done) {
            values.put("resolvedBy", actor);
            values.put("resolvedAt", Calendar.getInstance());
        } else {
            values.remove("resolvedBy");
            values.remove("resolvedAt");
        }
    }

    private static void edit(final WorkflowTaskContext context, final Resource comment, final String text)
        throws PersistenceException, InvalidPayloadException
    {
        final ModifiableValueMap edited = writable(comment);
        if (!text.equals(edited.get(TEXT_PROPERTY, String.class))) {
            edited.put("editedAt", Calendar.getInstance());
        }
        edited.put(TEXT_PROPERTY, text);
        if (Payloads.text(context.getEvent(), VISIBILITY_PROPERTY) != null) {
            visibility(context, writable(comment));
        }
        for (final String tagged : List.of(SEVERITY_FIELD, NATURE_FIELD)) {
            final String tag = Payloads.text(context.getEvent(), tagged);
            if (tag != null) {
                Objects.requireNonNull(comment.adaptTo(Taggable.class), "Taggable").tagReplacing(tag, false);
            }
        }
        if (context.getEvent().getPayload().containsKey(CITATION_PROPERTY)) {
            final String citation = Payloads.text(context.getEvent(), CITATION_PROPERTY);
            if (citation == null) {
                writable(comment).remove(CITATION_PROPERTY);
            } else {
                writable(comment).put(CITATION_PROPERTY, citation);
            }
        }
        if (context.getEvent().getPayload().containsKey(TOPIC_PROPERTY)) {
            final String topic = Payloads.text(context.getEvent(), TOPIC_PROPERTY);
            final ModifiableValueMap values = writable(comment);
            if (topic == null) {
                values.remove(TOPIC_PROPERTY);
            } else {
                values.put(TOPIC_PROPERTY, topic(comment, topic));
            }
        }
    }

    // A risk of the schema, by path
    private static String topic(final Resource near, final String path) throws InvalidPayloadException
    {
        final Resource topic = near.getResourceResolver().getResource(path);
        if (topic == null || !"sch:Topic".equals(topic.getValueMap().get(PRIMARY_TYPE, String.class))) {
            throw new InvalidPayloadException("There is no risk " + path);
        }
        return topic.getPath();
    }

    private static void write(final WorkflowTaskContext context, final Resource submission, final String actor,
        final String text) throws WorkflowException, PersistenceException
    {
        final String kind = Payloads.requireText(context.getEvent(), "kind", "Say what kind of comment this is");
        final String visibility = Objects.requireNonNullElse(Payloads.text(context.getEvent(), VISIBILITY_PROPERTY),
            PRIVATE_VISIBILITY);
        if (COMMENT_KIND.equals(kind) && !PRIVATE_VISIBILITY.equals(visibility)) {
            converse(context, submission, actor, text, visibility);
            return;
        }
        final Resource holder = holder(submission, kind, actor);
        if (ISSUE_KIND.equals(kind)) {
            keepGroup(context, holder);
        }
        final Map<String, Object> properties = new HashMap<>(Map.of(PRIMARY_TYPE, "sub:Comment",
            TEXT_PROPERTY, text, AUTHOR_PROPERTY, actor));
        final List<String> subjects = values(context, "subjects");
        if (!subjects.isEmpty()) {
            properties.put("subjects", subjects.toArray(String[]::new));
        }
        if (ISSUE_KIND.equals(kind)) {
            issueProperties(context, submission, properties);
        } else {
            final String group = Payloads.text(context.getEvent(), GROUP_PROPERTY);
            if (group != null) {
                properties.put(GROUP_PROPERTY, group);
            }
            visibility(context, properties);
        }
        final Resource comment = submission.getResourceResolver().create(holder, name("comment"), properties);
        for (final String tagged : List.of(SEVERITY_FIELD, NATURE_FIELD)) {
            final String tag = Payloads.text(context.getEvent(), tagged);
            if (ISSUE_KIND.equals(kind) && tag != null) {
                Objects.requireNonNull(comment.adaptTo(Taggable.class), "Taggable").tag(tag, false);
            }
        }
        passage(context, comment);
    }

    // PRETOTYPE: a comment for other reviewers starts a conversation in the lane of its readers: the writer's group, or
    // every reviewer; one for chosen reviewers goes to the writer's group, telling those chosen
    private static void converse(final WorkflowTaskContext context, final Resource submission, final String actor,
        final String text, final String visibility) throws WorkflowException, PersistenceException
    {
        if (!ALLOWED_VISIBILITIES.contains(visibility)) {
            throw new InvalidPayloadException("A comment is private, for a group, for some reviewers or for all of "
                + "them, not " + visibility);
        }
        final Map<String, Object> properties = new HashMap<>();
        final String group = Payloads.text(context.getEvent(), GROUP_PROPERTY);
        if (group != null) {
            properties.put(Conversations.OWNER_PROPERTY, group);
        }
        final List<String> subjects = values(context, "subjects");
        if (!subjects.isEmpty()) {
            properties.put("subjects", subjects.toArray(String[]::new));
        }
        final List<String> mentions = values(context, AUDIENCE_PROPERTY);
        if (PEOPLE_VISIBILITY.equals(visibility) && mentions.isEmpty()) {
            throw new InvalidPayloadException("Say which reviewers or groups the comment is for");
        }
        if (PEOPLE_VISIBILITY.equals(visibility)) {
            properties.put(MENTIONS_PROPERTY, mentions.toArray(String[]::new));
        }
        passage(context, Conversations.start(lane(context, submission, visibility), actor, text, properties));
    }

    // The lane of a comment's readers: the writer's group, for the group or chosen reviewers, or every reviewer
    private static Resource lane(final WorkflowTaskContext context, final Resource submission, final String visibility)
        throws WorkflowException, PersistenceException
    {
        if ("reviewers".equals(visibility)) {
            return Conversations.lane(submission, Conversations.REVIEWERS_LANE, null);
        }
        final String group = Payloads.requireText(context.getEvent(), GROUP_PROPERTY,
            "Say which group the comment is for");
        return Conversations.lane(submission, Conversations.GROUP_LANE, group);
    }

    // What only an issue keeps: the AI comment it was made from, the risk it is filed under, the policy it rests on and
    // the standard question it was raised from
    private static void issueProperties(final WorkflowTaskContext context, final Resource submission,
        final Map<String, Object> properties) throws WorkflowException
    {
        final String from = Payloads.text(context.getEvent(), "from");
        if (from != null) {
            properties.put("from", within(submission, from).getPath());
        }
        final String topic = Payloads.text(context.getEvent(), TOPIC_PROPERTY);
        if (topic != null) {
            properties.put(TOPIC_PROPERTY, topic(submission, topic));
        }
        for (final String kept : List.of(CITATION_PROPERTY, STANDARD_PROPERTY)) {
            final String value = Payloads.text(context.getEvent(), kept);
            if (value != null) {
                properties.put(kept, value);
            }
        }
    }

    // PRETOTYPE: who reads a comment, private unless the event says otherwise, and, picked, the reviewers and groups
    private static void visibility(final WorkflowTaskContext context, final Map<String, Object> properties)
        throws InvalidPayloadException
    {
        final String visibility = Objects.requireNonNullElse(Payloads.text(context.getEvent(), VISIBILITY_PROPERTY),
            PRIVATE_VISIBILITY);
        if (!ALLOWED_VISIBILITIES.contains(visibility)) {
            throw new InvalidPayloadException("A comment is private, for a group, for some reviewers or for all of "
                + "them, not " + visibility);
        }
        properties.put(VISIBILITY_PROPERTY, visibility);
        final List<String> audience = values(context, AUDIENCE_PROPERTY);
        if (PEOPLE_VISIBILITY.equals(visibility) && audience.isEmpty()) {
            throw new InvalidPayloadException("Say which reviewers or groups the comment is for");
        }
        if (PEOPLE_VISIBILITY.equals(visibility)) {
            properties.put(AUDIENCE_PROPERTY, audience.toArray(String[]::new));
        } else {
            properties.remove(AUDIENCE_PROPERTY);
        }
    }

    // The passage a comment points at, when it points at one
    private static void passage(final WorkflowTaskContext context, final Resource comment)
        throws PersistenceException
    {
        final String quote = Payloads.text(context.getEvent(), "quote");
        if (quote == null) {
            return;
        }
        final Map<String, Object> passage = new HashMap<>(Map.of(PRIMARY_TYPE, "sub:Context", "quote", quote));
        for (final String field : List.of("source", "prefix", "suffix")) {
            final String value = Payloads.text(context.getEvent(), field);
            if (value != null) {
                passage.put(field, value);
            }
        }
        final String page = Payloads.text(context.getEvent(), "page");
        if (page != null) {
            passage.put("page", Long.valueOf(page));
        }
        comment.getResourceResolver().create(comment, "context", passage);
    }

    // The reviewer group a review is written for, as the page writing an issue says, kept on the review the first
    // time: other reviewers cannot read who belongs to which group, but can read the review. A real version would
    // work it out here from the reviewer's memberships.
    private static void keepGroup(final WorkflowTaskContext context, final Resource review)
    {
        final String group = Payloads.text(context.getEvent(), GROUP_PROPERTY);
        final ModifiableValueMap values = writable(review);
        if (group != null && !values.containsKey(GROUP_PROPERTY)) {
            values.put(GROUP_PROPERTY, group);
        }
    }

    // Where a comment of this kind goes, made the first time one is written
    private static Resource holder(final Resource submission, final String kind, final String actor)
        throws PersistenceException, WorkflowException
    {
        final String name;
        final Map<String, Object> properties = new HashMap<>();
        switch (kind) {
            case ISSUE_KIND -> {
                for (final Resource child : submission.getChildren()) {
                    final var values = child.getValueMap();
                    if ("sub/Review".equals(child.getResourceType()) && actor.equals(values.get("reviewer"))
                        && Arrays.asList(values.get("tags", new String[0])).contains("in-progress")) {
                        return child;
                    }
                }
                name = "review-" + actor;
                properties.putAll(Map.of(PRIMARY_TYPE, "sub:Review", "reviewer", actor, "tags",
                    new String[] { "in-progress" }));
            }
            case COMMENT_KIND -> {
                name = "discussion";
                properties.put(PRIMARY_TYPE, "sub:Discussion");
            }
            case null, default -> throw new InvalidPayloadException(
                "What a reviewer writes is an issue or a comment, not " + kind);
        }
        final Resource existing = submission.getChild(name);
        return existing != null ? existing : submission.getResourceResolver().create(submission, name, properties);
    }

    private static Resource within(final Resource submission, final String path) throws WorkflowException
    {
        final Resource found = submission.getResourceResolver().getResource(path);
        if (found == null || !path.startsWith(submission.getPath() + "/")) {
            throw new InvalidPayloadException("There is no comment " + path + " on this submission");
        }
        return found;
    }

    private static Resource ownComment(final Resource submission, final String path, final String actor)
        throws WorkflowException
    {
        final Resource comment = within(submission, path);
        if (!actor.equals(comment.getValueMap().get(AUTHOR_PROPERTY, String.class))) {
            throw new NotAuthorizedException("Only its author can change a comment");
        }
        return comment;
    }

    // PRETOTYPE: an issue its author may change, and, while its group's letter is with the Chair, the Chair. Who
    // performs the Chair's task is not checked here: only the Chair's screen offers it
    private static Resource editable(final Resource submission, final String path, final String actor)
        throws WorkflowException, PersistenceException
    {
        final Resource comment = within(submission, path);
        final String author = comment.getValueMap().get(AUTHOR_PROPERTY, String.class);
        if (actor.equals(author)) {
            return comment;
        }
        // PRETOTYPE: the letter with the Chair is drawn from the whole group's issues, so the submission says so
        final Taggable tags = submission.adaptTo(Taggable.class);
        if (tags == null || !tags.hasTag(ChairDecisionHandler.WITH_CHAIR)) {
            throw new NotAuthorizedException("Only its author can change a comment");
        }
        // What the coordinator wrote, kept from the Chair's first change on, to show them what the Chair changed
        final ModifiableValueMap values = writable(comment);
        if (!actor.equals(values.get(CHANGED_BY, String.class))) {
            values.put("textBefore", values.get(TEXT_PROPERTY, ""));
            final Taggable issueTags = Objects.requireNonNull(comment.adaptTo(Taggable.class), "Taggable");
            values.put("tagsBefore", issueTags.getTags().toArray(String[]::new));
        }
        values.put(CHANGED_BY, actor);
        values.put("changedAt", Calendar.getInstance());
        return comment;
    }

    private static List<String> values(final WorkflowTaskContext context, final String name)
    {
        final Object value = context.getEvent().get(name);
        if (value instanceof final String[] many) {
            return Arrays.stream(many).filter(one -> !one.isBlank()).toList();
        }
        return value instanceof final String one && !one.isBlank() ? List.of(one) : List.of();
    }

    private static String name(final String prefix)
    {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
