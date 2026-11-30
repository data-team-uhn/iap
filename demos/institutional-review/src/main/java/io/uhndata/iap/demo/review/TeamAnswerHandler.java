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
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. The study team's answer to one of the points a reviewer group sent the study back with. The payload's
 * {@code issue} names the point, by path; {@code text}, the answer, kept as a reply to the point, one per point,
 * which a later answer replaces and an empty one removes; {@code status}, where the point stands for the team:
 * answered, waiting on the sponsor, or needing the principal investigator, kept on the point.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class TeamAnswerHandler implements ServiceTaskHandler
{
    private static final String ANSWER_NODE = "teamAnswer";

    private static final String TEXT_PROPERTY = "text";

    private static final String STATUS_PROPERTY = "teamStatus";

    private static final Set<String> TEAM_STATUSES = Set.of("answered", "sponsor-pending", "needs-pi");

    @Override
    public String getName()
    {
        return "teamAnswer";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final Resource issue = issue(submission, Payloads.text(context.getEvent(), "issue"));
        final ModifiableValueMap values = Objects.requireNonNull(issue.adaptTo(ModifiableValueMap.class),
            "The engine can write here");
        if (context.getEvent().getPayload().containsKey("status")) {
            final String status = Payloads.text(context.getEvent(), "status");
            if (status == null) {
                values.remove(STATUS_PROPERTY);
            } else if (TEAM_STATUSES.contains(status)) {
                values.put(STATUS_PROPERTY, status);
            } else {
                throw new InvalidPayloadException("A point is answered, waits on the sponsor or needs the PI");
            }
        }
        if (context.getEvent().getPayload().containsKey(TEXT_PROPERTY)) {
            answer(context, issue, Payloads.text(context.getEvent(), TEXT_PROPERTY));
        }
    }

    private static void answer(final WorkflowTaskContext context, final Resource issue, final String text)
        throws PersistenceException
    {
        final Resource existing = issue.getChild(ANSWER_NODE);
        if (text == null) {
            if (existing != null) {
                issue.getResourceResolver().delete(existing);
            }
        } else if (existing != null) {
            final ModifiableValueMap answer = Objects.requireNonNull(existing.adaptTo(ModifiableValueMap.class),
                "The engine can write here");
            answer.put(TEXT_PROPERTY, text);
            answer.put("answeredAt", Calendar.getInstance());
        } else {
            issue.getResourceResolver().create(issue, ANSWER_NODE, Map.of("jcr:primaryType", "sub:Reply",
                TEXT_PROPERTY, text, "author", context.getActor(), "answeredAt", Calendar.getInstance()));
        }
    }

    // A reviewer's point on the submission, by path: a comment of one of its reviews, not the letter with a decision
    private static Resource issue(final Resource submission, final String path) throws InvalidPayloadException
    {
        final Resource found = path == null || !path.startsWith(submission.getPath() + "/") ? null
            : submission.getResourceResolver().getResource(path);
        if (!isPoint(found)) {
            throw new InvalidPayloadException("There is no reviewer's point " + path + " on this submission");
        }
        return found;
    }

    // A comment of a review, not the letter that went with a decision
    private static boolean isPoint(final Resource found)
    {
        final Resource review = found == null ? null : found.getParent();
        return review != null && "sub/Comment".equals(found.getResourceType())
            && "sub/Review".equals(review.getResourceType()) && !found.getValueMap().containsKey("decision");
    }
}
