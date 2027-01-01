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

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.api.WorkflowFailedException;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The built-in service task that links what it acts on to content the event names. The activity's {@code to} says
 * which event entry holds that content's path. The link is of the activity's {@code linkType}. An event naming nothing
 * there links nothing, unless it has to give the label. That lets a workflow link as an option, such as a copy to what
 * it was copied from.
 *
 * <p>The link's label is the text in the event entry {@code labelFrom} names. Without a {@code labelFrom}, it is the
 * activity's {@code linkLabel}, if any. With {@code uniqueLabel}, a label that another link of the type already has is
 * refused, whatever its case.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class AddLinkHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "addLink";

    private static final String DESTINATION_PARAMETER = "to";

    @Reference
    private LinkManager linkTypes;

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final LinkActivity activity = new LinkActivity(context, this.linkTypes);
        final String label = activity.readLabel();
        final Resource destination = this.findDestination(context, activity);
        if (destination != null) {
            activity.requireAvailable(label);
            this.link(activity, destination, label);
            activity.recordChange("linked", label);
        }
    }

    /**
     * Finds what the event names to link to.
     *
     * @param context the task's context
     * @param activity what the task's activity asks for
     * @return the resource to link to; {@code null} if the event names none and may do so
     * @throws WorkflowException when the event has to name one and does not, or names nothing that is there, or names
     *             what the task works on
     */
    private Resource findDestination(final WorkflowTaskContext context, final LinkActivity activity)
        throws WorkflowException
    {
        final String entry = activity.requireParameter(DESTINATION_PARAMETER);
        final Resource destination = EventPaths.resourceAt(context, entry, "to link to");
        if (destination == null) {
            if (activity.isLabeledByEvent()) {
                throw new InvalidPayloadException("The " + entry + " is required");
            }
            return null;
        }
        if (destination.getPath().equals(activity.getHost().getPath())) {
            throw new InvalidPayloadException(destination.getPath() + " cannot be linked to itself");
        }
        return destination;
    }

    private void link(final LinkActivity activity, final Resource destination, final String label)
        throws WorkflowException, PersistenceException
    {
        final Content content = contentOf(destination);
        final Linkable links = activity.readHostLinks();
        final String failure = "Cannot link " + activity.getHost().getPath() + " to " + destination.getPath();
        try {
            links.addLink(content, activity.getLinkType(), label);
        } catch (final IllegalArgumentException e) {
            throw new InvalidPayloadException(failure + ": " + e.getMessage());
        } catch (final IllegalStateException e) {
            throw new PersistenceException(failure, e);
        }
    }

    /**
     * The content an event names to link to.
     *
     * @param destination what is at the path the event gives
     * @return it, as content
     * @throws WorkflowFailedException when it cannot be read as content
     */
    private static Content contentOf(final Resource destination) throws WorkflowFailedException
    {
        final Content content = destination.adaptTo(Content.class);
        if (content == null) {
            // Any resource adapts, except while the models are being registered again
            throw new WorkflowFailedException("Cannot read " + destination.getPath() + " as content to link to");
        }
        return content;
    }
}
