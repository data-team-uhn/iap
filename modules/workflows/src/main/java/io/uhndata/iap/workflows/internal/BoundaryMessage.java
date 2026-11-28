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
package io.uhndata.iap.workflows.internal;

import java.util.List;

import io.uhndata.iap.workflows.api.NoApplicableWorkflowException;
import io.uhndata.iap.workflows.api.WorkflowEvent;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.models.IntermediateCatchingEvent;

/**
 * A message a user task takes while it is open, besides being completed or timed out: the message a boundary event
 * on the task waits for, which fires that event.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class BoundaryMessage
{
    private final Activity activity;

    private final IntermediateCatchingEvent event;

    private BoundaryMessage(final Activity activity, final IntermediateCatchingEvent event)
    {
        this.activity = activity;
        this.event = event;
    }

    /**
     * Every message a task raised from the activity takes.
     *
     * @param activity a user task
     * @return one entry per boundary event on the activity that waits for a message, empty if none does
     */
    static List<BoundaryMessage> listAll(final Activity activity)
    {
        return activity.getBoundaryEvents().stream()
            .filter(IntermediateCatchingEvent::isMessageBoundaryEvent)
            .map(event -> new BoundaryMessage(activity, event))
            .toList();
    }

    /**
     * The boundary event an event aimed at a task fires.
     *
     * @param activity the user task the task was raised from
     * @param incoming the event aimed at the task, named after the message or marked as one
     * @return the message the event is
     * @throws NoApplicableWorkflowException when no boundary event on the task waits for it
     */
    static BoundaryMessage find(final Activity activity, final WorkflowEvent incoming)
        throws NoApplicableWorkflowException
    {
        return listAll(activity).stream()
            .filter(message -> incoming.isMessage(message.getName()))
            .findFirst()
            .orElseThrow(() -> new NoApplicableWorkflowException("A user task has nothing waiting for a "
                + incoming.getName() + " event: it can only be completed, run out of time, or take a message one of"
                + " its boundary events waits for"));
    }

    /**
     * The message's name, what an event aimed at the task is called to fire the boundary event.
     *
     * @return the boundary event's message name
     */
    String getName()
    {
        return this.event.getMessageName();
    }

    /**
     * The boundary event the message fires.
     *
     * @return the event
     */
    IntermediateCatchingEvent getEvent()
    {
        return this.event;
    }

    /**
     * Who may send the message: the boundary event's own performers. An event that names nobody admits the task's
     * own performers, since whoever may do the work may also say it is no longer needed.
     *
     * @return the principals it admits
     */
    List<String> listWhoMaySend()
    {
        final List<String> performers = this.event.getPerformers();
        return performers.isEmpty() ? this.activity.getPerformers() : performers;
    }
}
