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
package io.uhndata.iap.workflows.internal.handlers;

import org.apache.sling.api.resource.Resource;

import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.api.WorkflowFailedException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * What the tasks that change links read from their activity: whose links they change, of which type, and with which
 * label. The label is what the event gives in the entry the activity's {@code labelFrom} names. Without a
 * {@code labelFrom}, it is the activity's {@code linkLabel}, if any.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class LinkActivity
{
    private static final String LINK_TYPE_PARAMETER = "linkType";

    private static final String LABEL_PARAMETER = "linkLabel";

    private static final String LABEL_ENTRY_PARAMETER = "labelFrom";

    private static final String UNIQUE_LABEL_PARAMETER = "uniqueLabel";

    private final WorkflowTaskContext context;

    private final Resource host;

    private final String linkType;

    /**
     * Reads the activity of an executing task.
     *
     * @param context the task's context
     * @param linkTypes where the types of links are defined
     * @throws WorkflowDefinitionException when the activity names no link type, or one that is not defined; when its
     *             subject is unknown; or when nothing is at the path an earlier step recorded as created
     */
    LinkActivity(final WorkflowTaskContext context, final LinkManager linkTypes) throws WorkflowDefinitionException
    {
        this.context = context;
        this.host = ExecutionHost.of(context);
        this.linkType = this.requireParameter(LINK_TYPE_PARAMETER);
        if (linkTypes.getDefinition(this.linkType) == null) {
            throw new WorkflowDefinitionException(
                "The activity " + context.getActivity().getPath() + " names an unknown link type: " + this.linkType);
        }
    }

    /**
     * What the task's links belong to.
     *
     * @return the resource the task works on
     */
    Resource getHost()
    {
        return this.host;
    }

    /**
     * The type of the links the task changes.
     *
     * @return the name of a link type that is defined
     */
    String getLinkType()
    {
        return this.linkType;
    }

    /**
     * Reads what the task works on as something that holds links.
     *
     * @return its links
     * @throws WorkflowFailedException when it cannot be read so
     */
    Linkable readHostLinks() throws WorkflowFailedException
    {
        final Linkable links = this.host.adaptTo(Linkable.class);
        if (links == null) {
            // Any resource adapts, except while the models are being registered again
            throw new WorkflowFailedException("Cannot read " + this.host.getPath() + " as something with links");
        }
        return links;
    }

    /**
     * A parameter the task cannot do without.
     *
     * @param name the parameter's name
     * @return its text
     * @throws WorkflowDefinitionException when the activity does not set it
     */
    String requireParameter(final String name) throws WorkflowDefinitionException
    {
        final String value = this.readParameter(name);
        if (value == null) {
            throw new WorkflowDefinitionException(
                "The activity " + this.context.getActivity().getPath() + " needs its " + name);
        }
        return value;
    }

    /**
     * Whether the event gives the label.
     *
     * @return {@code true} if the activity names an entry of the event to read it from
     */
    boolean isLabeledByEvent()
    {
        return this.readParameter(LABEL_ENTRY_PARAMETER) != null;
    }

    /**
     * The label of the links the task changes.
     *
     * @return the label; {@code null} if the activity asks for none
     * @throws WorkflowException when the event is to give it and does not
     */
    String readLabel() throws WorkflowException
    {
        return this.isLabeledByEvent() ? this.requireEventLabel() : this.readParameter(LABEL_PARAMETER);
    }

    /**
     * The label the event gives.
     *
     * @return the label
     * @throws WorkflowException when the event does not give it, or the activity does not say which entry holds it
     */
    String requireEventLabel() throws WorkflowException
    {
        final String entry = this.requireParameter(LABEL_ENTRY_PARAMETER);
        return Payloads.requireText(this.context.getEvent(), entry, "The " + entry + " is required");
    }

    /**
     * Refuses a label that another link of the same type has, whatever its case, if the activity's
     * {@code uniqueLabel} asks for it. Any number of links may have no label.
     *
     * @param label the label of a link about to be added; may be {@code null}
     * @throws WorkflowException when the label is taken, or the links cannot be read
     */
    void requireAvailable(final String label) throws WorkflowException
    {
        if (label != null && this.needsUniqueLabel() && this.isTaken(label)) {
            throw new InvalidPayloadException("There is already one called " + label);
        }
    }

    /**
     * Records in the history what became of a link.
     *
     * @param change what the task did, such as {@code linked}
     * @param label the link's label; may be {@code null}
     */
    void recordChange(final String change, final String label)
    {
        final String role = change + " as " + this.linkType;
        this.context.recordRole(this.host, label == null ? role : role + ": " + label);
    }

    private boolean needsUniqueLabel()
    {
        return Boolean.parseBoolean(String.valueOf(this.context.getActivity().get(UNIQUE_LABEL_PARAMETER)));
    }

    private boolean isTaken(final String label) throws WorkflowFailedException
    {
        return this.readHostLinks().getLinks(this.linkType).stream()
            .anyMatch(link -> label.equalsIgnoreCase(link.getLabel()));
    }

    private String readParameter(final String name)
    {
        final Object value = this.context.getActivity().get(name);
        return value instanceof String ? (String) value : null;
    }
}
