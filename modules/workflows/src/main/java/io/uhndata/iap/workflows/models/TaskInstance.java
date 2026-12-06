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
package io.uhndata.iap.workflows.models;

import java.util.Calendar;
import java.util.List;
import java.util.Optional;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.models.annotations.DefaultInjectionStrategy;
import org.apache.sling.models.annotations.Model;
import org.apache.sling.models.annotations.injectorspecific.ValueMapValue;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.entities.models.EntityPart;

/**
 * A Sling Model wrapping a {@code wf:TaskInstance} node: something a running workflow waits on, raised where a token
 * parks. At a user task it is work a person owes; at a catching event standing in the flow, it is the message that
 * event waits for. It is a part of the workflow instance that raised it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Model(adaptables = Resource.class, resourceType = TaskInstance.RESOURCE_TYPE,
    defaultInjectionStrategy = DefaultInjectionStrategy.OPTIONAL)
public class TaskInstance extends EntityPart
{
    /** The {@code sling:resourceType} of a {@code wf:TaskInstance} node. */
    public static final String RESOURCE_TYPE = "wf/TaskInstance";

    /** The property holding the task's {@link #getStatus() status}. */
    public static final String STATUS_PROPERTY = "status";

    /** The {@link #getStatus() status} a task carries until it is completed or cancelled. */
    public static final String OPEN_STATUS = "created";

    /** The status of a task a person completed. */
    public static final String COMPLETED_STATUS = "completed";

    /** The status of a task nobody completed: its deadline ran out, or its instance was terminated. */
    public static final String CANCELLED_STATUS = "cancelled";

    /** The property holding when the task {@link #getStartTime() started} waiting. */
    public static final String START_TIME_PROPERTY = "startTime";

    /** The property listing the boundary events of the task that have {@link #getFiredEvents() already fired}. */
    public static final String FIRED_EVENTS_PROPERTY = "firedEvents";

    /** The property holding when the task {@link #getEndTime() ended}. */
    public static final String END_TIME_PROPERTY = "endTime";

    /** The property listing the outcomes the task may be decided with. */
    public static final String OUTCOME_OPTIONS_PROPERTY = "outcomeOptions";

    /** The property holding what completing the task is called. */
    public static final String ACTION_LABEL_PROPERTY = "actionLabel";

    /** The property listing the principals who may complete the task. */
    public static final String PERFORMERS_PROPERTY = "performers";

    @ValueMapValue
    private String taskDefinitionId;

    @ValueMapValue
    private String label;

    @ValueMapValue
    private String assignee;

    @ValueMapValue
    private String status;

    @ValueMapValue
    private Calendar startTime;

    @ValueMapValue
    private Calendar endTime;

    @ValueMapValue
    private Calendar dueDate;

    @ValueMapValue
    private String outcome;

    @ValueMapValue
    private String dueEventId;

    @ValueMapValue
    private String[] outcomeOptions;

    @ValueMapValue
    private String actionLabel;

    @ValueMapValue
    private String[] performers;

    @ValueMapValue
    private String[] firedEvents;

    /**
     * The {@link FlowNode#getElementId() element identifier} of the {@link #getDefinition() node} this task was raised
     * from.
     *
     * @return a BPMN element identifier
     */
    @NotNull
    public String getTaskDefinitionId()
    {
        return this.taskDefinitionId;
    }

    /**
     * The name this task is shown under in a task list.
     *
     * @return a label
     */
    @NotNull
    public String getLabel()
    {
        return this.label;
    }

    /**
     * Who is expected to deal with this task.
     *
     * @return a user name, or {@code null} if the task has not been assigned to anyone in particular
     */
    @Nullable
    public String getAssignee()
    {
        return this.assignee;
    }

    /**
     * Where this task stands, e.g. {@code created}, {@code claimed}, {@code completed} or {@code cancelled}.
     *
     * @return a status
     */
    @NotNull
    public String getStatus()
    {
        return this.status;
    }

    /**
     * When this task became active.
     *
     * @return a copy of the start date, or {@code null} if not recorded
     */
    @Nullable
    public Calendar getStartTime()
    {
        // A copy, since Calendar is mutable and callers must not be able to alter the model's own state
        return this.startTime == null ? null : (Calendar) this.startTime.clone();
    }

    /**
     * When this task was completed or cancelled.
     *
     * @return a copy of the end date, or {@code null} if this task is still open
     */
    @Nullable
    public Calendar getEndTime()
    {
        // A copy, since Calendar is mutable and callers must not be able to alter the model's own state
        return this.endTime == null ? null : (Calendar) this.endTime.clone();
    }

    /**
     * When this task is expected to be dealt with by.
     *
     * @return a copy of the deadline, or {@code null} if this task has no deadline
     */
    @Nullable
    public Calendar getDueDate()
    {
        // A copy, since Calendar is mutable and callers must not be able to alter the model's own state
        return this.dueDate == null ? null : (Calendar) this.dueDate.clone();
    }

    /**
     * What the person dealt with this task by deciding, e.g. {@code approved}. This is what the gateway downstream
     * of the task routes on, which is why it is recorded separately from the {@link #getStatus() status}: the
     * status says the task is over, the outcome says how.
     *
     * @return an outcome, or {@code null} if this task has not been completed
     */
    @Nullable
    public String getOutcome()
    {
        return this.outcome;
    }

    /**
     * The boundary event whose timer set this task's {@link #getDueDate() deadline}, named by its element
     * identifier. An activity may be watched by several timers, and this says which one fires when the deadline
     * passes.
     *
     * @return an element identifier, or {@code null} when nothing is counting down to this task
     */
    @Nullable
    public String getDueEventId()
    {
        return this.dueEventId;
    }

    /**
     * The decisions this task may be completed with, as its {@link Activity#getOutcomeOptions() defining activity}
     * offered them when the task was raised.
     *
     * <p>Copied onto the task, as the {@link #getLabel() label} is, so whoever has to do it can read the decision
     * without reading the workflow it came from. The copy describes the decision: completion still checks an outcome
     * against the definition.</p>
     *
     * @return the outcomes on offer, empty when completing this task is not a decision
     */
    @NotNull
    public List<String> getOutcomeOptions()
    {
        return this.outcomeOptions == null ? List.of() : List.of(this.outcomeOptions);
    }

    /**
     * What completing this task is called, as its {@link Activity#getActionLabel() defining activity} named it when
     * the task was raised: what the button doing it says, where the {@link #getLabel() label} says what the task is.
     *
     * @return the action's label, or {@code null} when the activity names none and the label stands for it
     */
    @Nullable
    public String getActionLabel()
    {
        return this.actionLabel;
    }

    /**
     * The principals who may complete this task, as the {@link #getDefinition() node it was raised from} named them.
     * They are copied when the task is raised, with {@code @creator} already answered against the host it drives.
     *
     * <p>Recorded on the task so that "what is waiting for me" can be asked of tasks alone: whoever may complete it
     * can rarely read the workflow it came from, and a listing cannot run the engine per row to find out. It is a
     * description and not a permission — every completion is still checked against the definition — so finding a task
     * here is not what makes it lawful to complete.</p>
     *
     * @return the principals the task admits, empty when it names none, which admits nobody
     */
    @NotNull
    public List<String> getPerformers()
    {
        return this.performers == null ? List.of() : List.of(this.performers);
    }

    /**
     * The boundary events watching this task that have already fired, named by their
     * {@link FlowNode#getElementId() element identifiers}.
     *
     * <p>Only a non-interrupting event can fire and leave the task open. The task's next
     * {@link #getDueDate() deadline} is armed from the timers not listed here, so a deadline that has passed is not
     * delivered again on every sweep.</p>
     *
     * @return the identifiers of the events that have fired, empty for a task nothing has happened to yet
     */
    @NotNull
    public List<String> getFiredEvents()
    {
        return this.firedEvents == null ? List.of() : List.of(this.firedEvents);
    }

    /**
     * The instance that raised this task, which is simply its parent.
     *
     * @return the owning workflow instance, or {@code null} if this task is stored outside one
     */
    @Nullable
    public WorkflowInstance getWorkflowInstance()
    {
        return this.getParent(WorkflowInstance.RESOURCE_TYPE, WorkflowInstance.class);
    }

    /**
     * The node in the workflow definition this task was raised from: a user task's {@link Activity}, or a
     * free-standing {@link IntermediateCatchingEvent}. It is found by looking the {@link #getTaskDefinitionId()
     * identifier} up in the version the instance is executing.
     *
     * @return the defining node, or {@code null} if the instance, its version, or the named node cannot be resolved,
     *         or that node is neither of the two
     */
    @Nullable
    public FlowNode getDefinition()
    {
        return Optional.ofNullable(this.getWorkflowInstance())
            .map(WorkflowInstance::getWorkflowVersion)
            .map(version -> version.getFlowNode(this.taskDefinitionId))
            .filter(TaskInstance::canRaiseTasks)
            .orElse(null);
    }

    /**
     * Whether a task can have been raised from a node: one a token {@link FlowNode#raisesTask() parks on}. The node's
     * own resource type has the last word, since a node of an unclaimed resource type is built as an activity without
     * being one.
     *
     * @param node a node of the definition
     * @return {@code true} if a task can have been raised from it
     */
    private static boolean canRaiseTasks(final FlowNode node)
    {
        return node.raisesTask()
            && (node.isOfType(Activity.RESOURCE_TYPE) || node.isOfType(IntermediateCatchingEvent.RESOURCE_TYPE));
    }
}
