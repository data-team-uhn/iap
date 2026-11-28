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
package io.uhndata.iap.workflows.internal.checks;

import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.workflows.internal.TaskCompletion;
import io.uhndata.iap.workflows.models.FlowNodeType;
import io.uhndata.iap.workflows.models.IntermediateCatchingEvent;
import io.uhndata.iap.workflows.models.WorkflowVersion;
import io.uhndata.iap.workflows.spi.ValidityCheck;

/**
 * Check that every catching event waiting for a message names one the engine can deliver. A catching event standing
 * in the flow, and a message boundary event, must name their message: without one, nothing could ever reach them, and
 * a token waiting there could never be carried on. A boundary event may not wait for {@code complete} or
 * {@code timeout}, which the task it watches takes as its own events, so it would never fire.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class CatchingEventCheck implements ValidityCheck
{
    /** What the vocabulary says a message event is built from in BPMN. */
    private static final String MESSAGE_DEFINITION = "bpmn:messageEventDefinition";

    @Override
    public boolean appliesTo(final Resource target)
    {
        return target.isResourceType(WorkflowVersion.RESOURCE_TYPE);
    }

    @Override
    public List<String> check(final Resource version)
    {
        final List<IntermediateCatchingEvent> events =
            Objects.requireNonNull(version.adaptTo(WorkflowVersion.class), "It applies to workflow versions only")
                .getAllFlowNodes().stream()
                .filter(IntermediateCatchingEvent.class::isInstance)
                .map(IntermediateCatchingEvent.class::cast)
                .toList();
        return Stream.concat(
            events.stream()
                .filter(CatchingEventCheck::waitsForNothing)
                .map(event -> "the catching event " + event.getElementId() + " waits for nothing: it names no message"),
            events.stream()
                .filter(CatchingEventCheck::waitsForATaskEvent)
                .map(event -> "the boundary event " + event.getElementId() + " waits for " + event.getMessageName()
                    + ", which the task it watches takes as its own event"))
            .toList();
    }

    /**
     * Whether a catching event that has to name a message names none. A boundary event needs one only when the
     * vocabulary says it is a message event: a timer or an error boundary event waits for something else.
     *
     * @param event a catching event
     * @return {@code true} if it should wait for a message and names none
     */
    private static boolean waitsForNothing(final IntermediateCatchingEvent event)
    {
        return event.getMessageName() == null && (event.getActivity() == null || isMessageEvent(event));
    }

    private static boolean isMessageEvent(final IntermediateCatchingEvent event)
    {
        final FlowNodeType type = event.getFlowNodeType();
        return type != null && MESSAGE_DEFINITION.equals(type.getXmlChildElement());
    }

    /**
     * Whether a boundary event waits for an event its task takes for itself, so it can never fire.
     *
     * @param event a catching event
     * @return {@code true} if it watches an activity and waits for {@code complete} or {@code timeout}
     */
    private static boolean waitsForATaskEvent(final IntermediateCatchingEvent event)
    {
        final String message = event.getMessageName();
        return event.getActivity() != null
            && (TaskCompletion.COMPLETE_EVENT.equals(message) || TaskCompletion.TIMEOUT_EVENT.equals(message));
    }
}
