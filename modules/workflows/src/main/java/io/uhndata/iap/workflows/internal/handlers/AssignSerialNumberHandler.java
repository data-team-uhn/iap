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

import java.util.Objects;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.counters.api.SeriesCounter;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The built-in service task that gives its host a serial number, such as {@code IA-00042}: the next number of the
 * activity's {@code series}, zero-padded to {@code digits} digits when the activity sets them, after its
 * {@code prefix}, if it has one. Workflows numbering from one series share its count, whatever their prefixes. The
 * number goes in the host's {@value #SERIAL_NUMBER_PROPERTY}, or in the {@code property} the activity names, such as
 * a submission's title. A host keeps the value it has there, so a step run again, as when a submission comes back for
 * review, leaves it alone.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class AssignSerialNumberHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "assignSerialNumber";

    /** The host property holding its serial number, unless the activity names another. */
    public static final String SERIAL_NUMBER_PROPERTY = "serialNumber";

    private static final String PROPERTY_PARAMETER = "property";

    private static final String SERIES_PARAMETER = "series";

    private static final String PREFIX_PARAMETER = "prefix";

    private static final String DIGITS_PARAMETER = "digits";

    @Reference
    private SeriesCounter counter;

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource host = ExecutionHost.of(context);
        final Activity activity = context.getActivity();
        final String property =
            Objects.requireNonNullElse(activity.get(PROPERTY_PARAMETER, String.class), SERIAL_NUMBER_PROPERTY);
        if (host.getValueMap().containsKey(property)) {
            return;
        }
        final String prefix = Objects.requireNonNullElse(activity.get(PREFIX_PARAMETER, String.class), "");
        final String serialNumber = prefix + String.format("%0" + width(activity) + "d", this.next(context));
        VersioningUtils.checkOut(host);
        Objects.requireNonNull(host.adaptTo(ModifiableValueMap.class), "The engine can write its host")
            .put(property, serialNumber);
        context.recordRole(host, "numbered " + serialNumber);
    }

    private long next(final WorkflowTaskContext context) throws WorkflowDefinitionException, PersistenceException
    {
        final Activity activity = context.getActivity();
        final String series = activity.get(SERIES_PARAMETER, String.class);
        if (series == null || series.isEmpty()) {
            throw new WorkflowDefinitionException("The activity " + activity.getPath()
                + " numbers its host without naming a series");
        }
        try {
            return this.counter.next(context.getResourceResolver(), series);
        } catch (final IllegalArgumentException e) {
            throw new WorkflowDefinitionException("The activity " + activity.getPath() + " numbers its host in the "
                + "series " + series + ", which is named with letters, digits, hyphens and underscores");
        }
    }

    // How many digits the number takes at least, zero-padded: none beyond its own unless the activity says
    private static long width(final Activity activity)
    {
        final Long digits = activity.get(DIGITS_PARAMETER, Long.class);
        return digits == null || digits < 1 ? 1 : digits;
    }
}
