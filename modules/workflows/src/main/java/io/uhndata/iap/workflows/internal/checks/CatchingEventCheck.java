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
import java.util.stream.Collectors;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.validation.spi.ValidityCheck;
import io.uhndata.iap.workflows.models.IntermediateCatchingEvent;
import io.uhndata.iap.workflows.models.WorkflowVersion;

/**
 * Check that every catching event standing in the flow names the message it waits for. Without one, a token reaching
 * it would have nothing to wait for, and its instance could never be carried on from there.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ValidityCheck.class)
public class CatchingEventCheck implements ValidityCheck
{
    @Override
    public boolean appliesTo(final Resource target)
    {
        return target.isResourceType(WorkflowVersion.RESOURCE_TYPE);
    }

    @Override
    public List<String> check(final Resource version)
    {
        return Objects.requireNonNull(version.adaptTo(WorkflowVersion.class), "It applies to workflow versions only")
            .getFlowNodes().stream()
            .filter(node -> node instanceof IntermediateCatchingEvent)
            .filter(node -> ((IntermediateCatchingEvent) node).getMessageName() == null)
            .map(node -> "the catching event " + node.getElementId() + " waits for nothing: it names no message")
            .collect(Collectors.toList());
    }
}
