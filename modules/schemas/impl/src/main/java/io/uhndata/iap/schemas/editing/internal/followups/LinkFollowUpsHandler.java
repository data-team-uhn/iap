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
package io.uhndata.iap.schemas.editing.internal.followups;

import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * Lets follow-ups start from a schema version as they start from the schema's other versions. A follow-up's part that
 * starts from a part of another version is linked to the part at the same place in this one. It stays as it is when
 * this version has nothing at that place, when the part there takes another answer, or when the follow-up's part
 * already has a link into this version.
 *
 * <p>Follow-up versions of every state get the links. Links do not change what a version asks, so an active one may
 * gain them.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class LinkFollowUpsHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "linkFollowUps";

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource host = ExecutionHost.of(context);
        if (!host.isResourceType(SchemaVersion.RESOURCE_TYPE)) {
            throw new WorkflowDefinitionException("The " + HANDLER_NAME
                + " task only applies to schema versions, not to " + host.getResourceType());
        }
        final SchemaVersion version =
            Objects.requireNonNull(host.adaptTo(SchemaVersion.class), "A schema version adapts to its model");
        final ResourceResolver resolver = context.getResourceResolver();
        final Set<String> linked = new TreeSet<>();
        for (final CarriedPart part : CarriedPart.findPartsLinkedToSiblingsOf(version)) {
            final SchemaPart match = part.findMatchIn(version);
            if (match != null) {
                link(part, match);
                linked.add(part.getVersion().getPath());
            }
        }
        for (final String followUp : linked) {
            context.recordRole(Objects.requireNonNull(resolver.getResource(followUp), "A part belongs to a version"),
                "linked to " + version.getPath());
        }
    }

    private static void link(final CarriedPart part, final SchemaPart source) throws InvalidPayloadException
    {
        try {
            part.startFrom(source);
        } catch (final IllegalArgumentException e) {
            throw new InvalidPayloadException("Cannot link " + part.getPart().getPath() + " to " + source.getPath()
                + ": " + e.getMessage());
        }
    }
}
