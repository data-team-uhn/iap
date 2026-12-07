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
import java.util.UUID;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. The service task after the REB Chair decided a review its coordinator sent them: on {@code send}, the
 * Letter of Review goes to the study team as the coordinator's request for changes, saying the Chair reviewed it; on
 * {@code approved}, the Chair approves the study, with the decision letter, signed by them; on {@code return}, the
 * review goes back to its coordinator, with the Chair's note, to make the changes the Chair asked for.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class ChairDecisionHandler implements ServiceTaskHandler
{
    /** The tag on the review, and on the submission, while the letter is with the Chair. */
    static final String WITH_CHAIR = "chair-review";

    private static final String NOTE_PROPERTY = "chairNote";

    private static final String NOTE_BY_PROPERTY = "chairNoteBy";

    private static final String RETURNED_AT_PROPERTY = "returnedAt";

    private static final String APPROVED_OUTCOME = "approved";

    @Override
    public String getName()
    {
        return "chairDecision";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final Resource review = withChair(submission);
        if (review == null) {
            throw new WorkflowDefinitionException("No review of " + submission.getPath() + " is with the Chair");
        }
        final String outcome = Payloads.requireText(context.getEvent(), "outcome", "The Chair sends or returns it");
        final String note = Payloads.text(context.getEvent(), "outcomeNote");
        final Taggable reviewTags = Objects.requireNonNull(review.adaptTo(Taggable.class), "A review can be tagged");
        final ModifiableValueMap values = Objects.requireNonNull(review.adaptTo(ModifiableValueMap.class),
            "A review can be written");
        reviewTags.untag(WITH_CHAIR, true);
        Objects.requireNonNull(submission.adaptTo(Taggable.class), "A submission can be tagged")
            .untag(WITH_CHAIR, true);
        values.remove(ToChairHandler.RECOMMENDS_PROPERTY);
        if ("send".equals(outcome) || APPROVED_OUTCOME.equals(outcome)) {
            if (note == null) {
                throw new WorkflowDefinitionException("The Chair sends the letter itself");
            }
            final boolean approved = APPROVED_OUTCOME.equals(outcome);
            reviewTags.tag(approved ? APPROVED_OUTCOME : "changes-requested", true);
            values.put("decidedAt", Calendar.getInstance());
            values.remove(NOTE_PROPERTY);
            values.remove(NOTE_BY_PROPERTY);
            values.remove(RETURNED_AT_PROPERTY);
            // The coordinator's own paragraph went with this letter; the next round's starts without it
            values.remove("letterRemarks");
            // A request for changes is the coordinator's letter, reviewed by the Chair; an approval, the Chair's own
            context.getResourceResolver().create(review, "decision-" + UUID.randomUUID(), approved
                ? Map.of("jcr:primaryType", "sub:Comment", "author", context.getActor(), "text", note,
                    "decision", APPROVED_OUTCOME)
                : Map.of("jcr:primaryType", "sub:Comment", "author", values.get("reviewer", String.class), "text", note,
                    "decision", "changes-requested", "reviewedBy", context.getActor()));
        } else {
            reviewTags.tag("in-progress", true);
            values.put(RETURNED_AT_PROPERTY, Calendar.getInstance());
            values.put(NOTE_BY_PROPERTY, context.getActor());
            if (note == null) {
                values.remove(NOTE_PROPERTY);
            } else {
                values.put(NOTE_PROPERTY, note);
            }
        }
    }

    static Resource withChair(final Resource submission)
    {
        for (final Resource child : submission.getChildren()) {
            final Taggable tags = child.adaptTo(Taggable.class);
            if ("sub:Review".equals(child.getValueMap().get("jcr:primaryType", String.class)) && tags != null
                && tags.hasTag(WITH_CHAIR)) {
                return child;
            }
        }
        return null;
    }
}
