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

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.Schema;
import io.uhndata.iap.schemas.models.SchemaPart;
import io.uhndata.iap.schemas.models.SchemaVersion;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * Sets which part of an original's schema a part of a follow-up starts from. The event names the schema in
 * {@code original}, and a part of its active version in {@code source}. Without a {@code source}, the part starts from
 * nothing in that schema. What it starts from in other schemas stays.
 *
 * <p>The part is linked to what is at the same place in the retired versions too. A version where nothing matches keeps
 * its links, as {@link PartLinker#linkInEveryPublishedVersion} describes.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class SetPartSourceHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "setPartSource";

    private static final String ORIGINAL_PARAMETER = "original";

    private static final String SOURCE_PARAMETER = "source";

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource host = ExecutionHost.of(context);
        if (!host.isResourceType(SchemaPart.RESOURCE_TYPE)) {
            throw new WorkflowDefinitionException("The " + HANDLER_NAME
                + " task only applies to parts of a schema version, not to " + host.getResourceType());
        }
        final SchemaPart part =
            Objects.requireNonNull(host.adaptTo(SchemaPart.class), "A schema part adapts to its model");
        final Schema original = requireOriginal(context);
        final String sourcePath = Payloads.text(context.getEvent(), SOURCE_PARAMETER);
        if (sourcePath == null) {
            new PartLinker(part).unlinkFrom(original);
            context.recordRole(host, "starts from nothing in " + original.getPath());
        } else {
            new PartLinker(part).linkInEveryPublishedVersion(requireSource(part, original, sourcePath));
            context.recordRole(host, "starts from " + sourcePath);
        }
    }

    private static Schema requireOriginal(final WorkflowTaskContext context) throws InvalidPayloadException
    {
        final String path = Payloads.requireText(context.getEvent(), ORIGINAL_PARAMETER, "The original is required");
        final Resource original = context.getResourceResolver().getResource(path);
        if (original == null || !original.getPath().startsWith(CarriedPart.LIVE_SCHEMAS_PATH)
            || !original.isResourceType(Schema.RESOURCE_TYPE)) {
            throw new InvalidPayloadException("There is no schema at " + path);
        }
        return Objects.requireNonNull(original.adaptTo(Schema.class), "A schema adapts to its model");
    }

    private static SchemaPart requireSource(final SchemaPart part, final Schema original, final String path)
        throws InvalidPayloadException
    {
        if (!part.mayCarryOver()) {
            throw new InvalidPayloadException("A part of this type cannot start from another");
        }
        final SchemaVersion active = original.getActiveVersion();
        if (active == null) {
            throw new InvalidPayloadException("No version of " + original.getPath() + " is active");
        }
        final SchemaPart source = active.getParts().stream()
            .filter(candidate -> candidate.getPath().equals(path))
            .findFirst()
            .orElseThrow(() -> new InvalidPayloadException("There is no part at " + path
                + " in the active version of " + original.getPath()));
        if (!part.isCompatibleWith(source)) {
            throw new InvalidPayloadException("This part cannot start from " + path
                + ", which takes another kind of answer");
        }
        return source;
    }
}
