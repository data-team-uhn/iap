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

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.internal.HostAccess;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The {@code grantRead} service task: lets the users and groups the activity names in {@code principals} read the
 * host from then on. The engine already admits the person an instance runs for and the performers of its tasks; this
 * admits somebody at a given point of the process, such as the people who follow what was submitted, who should not
 * see it while it is a draft.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class GrantReadHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "grantRead";

    /** The activity property naming who is admitted. */
    private static final String PRINCIPALS_PARAMETER = "principals";

    private final HostAccess access;

    /**
     * Constructor.
     *
     * @param access writes read access on the host
     */
    @Activate
    public GrantReadHandler(@Reference final HostAccess access)
    {
        this.access = access;
    }

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final List<String> names = principals(context.getActivity().get(PRINCIPALS_PARAMETER));
        if (names.isEmpty()) {
            throw new WorkflowDefinitionException("The activity " + context.getActivity().getPath()
                + " does not configure the " + PRINCIPALS_PARAMETER + " to admit");
        }
        final Resource host = ExecutionHost.of(context);
        this.access.grantRead(host.getResourceResolver(), host, names);
        context.recordRole(host, "readable by " + String.join(", ", names));
    }

    /**
     * The names an activity configures, which a definition holding one stores as a single value.
     *
     * @param setting the activity's property
     * @return the names that are not blank, in the activity's order
     */
    private static List<String> principals(final Object setting)
    {
        final List<?> values = setting instanceof Object[] ? Arrays.asList((Object[]) setting) : Arrays.asList(setting);
        return values.stream()
            .filter(String.class::isInstance)
            .map(value -> ((String) value).trim())
            .filter(value -> !value.isEmpty())
            .collect(Collectors.toList());
    }
}
