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

import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.notifications.api.NotificationContext;
import io.uhndata.iap.notifications.api.NotificationService;
import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.InvalidStateException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. The study team's answer to one of the points a reviewer group sent them. The payload's {@code issue}
 * names the point, by path, or its thread with the team; {@code text}, the answer, which a later answer replaces
 * and an empty one removes; {@code status}, where the point stands for the team: answered, waiting on the sponsor,
 * or needing the principal investigator. The answer is held in the point's thread until the team sends the study
 * back into review, except for a question asked while the study stays in review, which is answered at once. With
 * {@code read} naming a thread instead, it records that the team member read it. With {@code ask}, a question about
 * the point named by {@code issue}, sent at once; with {@code start}, a question about the parts the {@code subjects}
 * name, to the reviewer group {@code owner}, sent at once, while the study is in review or back with the team. Each
 * question tells the group it is for.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class TeamAnswerHandler implements ServiceTaskHandler
{
    private static final String TEXT_PROPERTY = "text";

    private static final String STATUS_PROPERTY = "status";

    private static final Set<String> TEAM_STATUSES = Set.of("answered", "sponsor-pending", "needs-pi");

    private static final String TEAM_ASKED_TEMPLATE = "/libs/iap/notificationTemplates/teamAsked";

    private static final Logger LOGGER = LoggerFactory.getLogger(TeamAnswerHandler.class);

    @Reference
    private NotificationService notifications;

    @Override
    public String getName()
    {
        return "teamAnswer";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final String read = Payloads.text(context.getEvent(), "read");
        if (read != null) {
            Conversations.read(thread(submission, read), context.getActor());
            return;
        }
        if (asking(context, submission)) {
            return;
        }
        final Resource thread = thread(submission, Payloads.text(context.getEvent(), "issue"));
        final boolean answering = context.getEvent().getPayload().containsKey(TEXT_PROPERTY);
        final boolean statusing = context.getEvent().getPayload().containsKey(STATUS_PROPERTY);
        if (!answering && !statusing) {
            return;
        }
        final String status = Payloads.text(context.getEvent(), STATUS_PROPERTY);
        if (status != null && !TEAM_STATUSES.contains(status)) {
            throw new InvalidPayloadException("A point is answered, waits on the sponsor or needs the PI");
        }
        final Resource held = held(thread);
        final String text = answering ? Objects.requireNonNullElse(Payloads.text(context.getEvent(), TEXT_PROPERTY), "")
            : valueOf(held, TEXT_PROPERTY);
        answer(context, thread, held, text, statusing ? status : blankAsNull(valueOf(held, STATUS_PROPERTY)));
    }

    // PRETOTYPE: a question of the team's, about a point it was sent or about parts of the submission, which goes at
    // once and tells the group it is for
    private boolean asking(final WorkflowTaskContext context, final Resource submission)
        throws WorkflowException, PersistenceException
    {
        final String ask = Payloads.text(context.getEvent(), "ask");
        final String start = Payloads.text(context.getEvent(), "start");
        if (ask == null && start == null) {
            return false;
        }
        final Map<String, Object> sent = new HashMap<>(Map.of(Conversations.SIDE_PROPERTY, Conversations.TEAM_SIDE,
            Conversations.SENT_AT, Calendar.getInstance(), Conversations.QUESTION_PROPERTY, true));
        final Resource thread;
        if (ask != null) {
            thread = thread(submission, Payloads.text(context.getEvent(), "issue"));
            sent.put(Conversations.ROUND_PROPERTY, thread.getValueMap().get(Conversations.ROUND_PROPERTY, 0L));
            Conversations.message(thread, context.getActor(), ask, sent);
        } else {
            thread = started(context, submission, start, sent);
        }
        final String owner = thread.getValueMap().get(Conversations.OWNER_PROPERTY, String.class);
        if (owner != null) {
            tell(context, submission, owner);
        }
        return true;
    }

    // A question the team starts, about parts of the submission, while the reviewers have it or have sent it back
    private static Resource started(final WorkflowTaskContext context, final Resource submission, final String text,
        final Map<String, Object> first) throws WorkflowException, PersistenceException
    {
        final Taggable tags = submission.adaptTo(Taggable.class);
        if (tags == null || !tags.hasTag("in-review") && !tags.hasTag("changes-requested")) {
            throw new InvalidStateException("The reviewers can be asked only while they review the study");
        }
        final String owner = Payloads.requireText(context.getEvent(), "owner", "Say which reviewer group to ask");
        if (!Conversations.groupsOf(submission).contains(owner)) {
            throw new InvalidPayloadException(owner + " does not review this study");
        }
        final Map<String, Object> properties = new HashMap<>(Map.of(Conversations.OWNER_PROPERTY, owner,
            Conversations.RAISED_BY, Conversations.TEAM_SIDE));
        final String question = Payloads.text(context.getEvent(), "question");
        if (question != null) {
            properties.put("question", question);
        }
        final Object subjects = context.getEvent().get("subjects");
        if (subjects instanceof final String[] many) {
            properties.put("subjects", many);
        } else if (subjects instanceof final String one && !one.isBlank()) {
            properties.put("subjects", new String[] { one });
        }
        return Conversations.start(Conversations.lane(submission, Conversations.TEAM_LANE, null), context.getActor(),
            text, properties, first);
    }

    // The group a question is for hears of it once it is kept
    private void tell(final WorkflowTaskContext context, final Resource submission, final String owner)
    {
        final NotificationContext notification = NotificationContext.about(submission).becauseOf("team-asked")
            .by(context.getActor()).using(TEAM_ASKED_TEMPLATE).build();
        context.afterCommit(() -> {
            try {
                this.notifications.notify(notification, List.of(owner));
            } catch (final RuntimeException e) {
                LOGGER.warn("The reviewers could not be told of the study team's question: {}", e.getMessage());
            }
        });
    }

    // The answer written, replacing the one held, or removed when it says nothing
    private static void answer(final WorkflowTaskContext context, final Resource thread, final Resource held,
        final String text, final String status) throws PersistenceException
    {
        if (text.isEmpty() && status == null) {
            if (held != null) {
                thread.getResourceResolver().delete(held);
            }
            return;
        }
        if (held != null) {
            final ModifiableValueMap values = Conversations.writable(held);
            values.put(TEXT_PROPERTY, text);
            values.put("editedAt", Calendar.getInstance());
            if (status == null) {
                values.remove(STATUS_PROPERTY);
            } else {
                values.put(STATUS_PROPERTY, status);
            }
            return;
        }
        final Map<String, Object> properties = new HashMap<>(Map.of(Conversations.SIDE_PROPERTY,
            Conversations.TEAM_SIDE));
        if (status != null) {
            properties.put(STATUS_PROPERTY, status);
        }
        if (Conversations.isImmediate(thread)) {
            properties.put(Conversations.SENT_AT, Calendar.getInstance());
            properties.put(Conversations.ROUND_PROPERTY, thread.getValueMap().get(Conversations.ROUND_PROPERTY, 0L));
        } else {
            properties.put(Conversations.HELD_PROPERTY, true);
        }
        Conversations.message(thread, context.getActor(), text, properties);
    }

    private static String blankAsNull(final String value)
    {
        return value.isEmpty() ? null : value;
    }

    private static String valueOf(final Resource message, final String property)
    {
        return message == null ? "" : message.getValueMap().get(property, "");
    }

    // The team's answer not sent yet in a thread, or, for a question asked while the study stays in review, its
    // latest answer, which a new one replaces
    private static Resource held(final Resource thread)
    {
        Resource found = null;
        final boolean asked = thread.getValueMap().get("asked", false);
        for (final Resource message : Conversations.messages(thread)) {
            final var values = message.getValueMap();
            if (Conversations.TEAM_SIDE.equals(values.get(Conversations.SIDE_PROPERTY, String.class))
                && (values.get(Conversations.HELD_PROPERTY, false) || asked)) {
                found = message;
            }
        }
        return found;
    }

    // A thread with the team on this submission, by its path or the path of the point it was sent as
    private static Resource thread(final Resource submission, final String path) throws InvalidPayloadException
    {
        final Resource found = path == null || !path.startsWith(submission.getPath() + "/") ? null
            : submission.getResourceResolver().getResource(path);
        if (Conversations.isThread(found) && Conversations.TEAM_LANE.equals(Conversations.audienceOf(found))) {
            return found;
        }
        final Resource sent = path == null ? null : Conversations.sentAs(submission, path);
        if (sent == null) {
            throw new InvalidPayloadException("No point " + path + " was sent to the study team");
        }
        return sent;
    }
}
