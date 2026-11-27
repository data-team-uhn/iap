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

import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The built-in service task that gives its host a serial number, such as {@code IA-00042}. The number is the
 * activity's {@code prefix}, then the next number of that prefix's series, zero-padded to {@code digits} digits when
 * the activity sets them. A host keeps the number it has, so a step run again, as when a submission comes back for
 * review, leaves it alone.
 *
 * <p>Each series is counted at {@code /Counters/<prefix>}. Two deliveries numbering at once would read the same count
 * and write the same next value, which the repository merges silently, handing out one number twice. So each also
 * writes a claim of its own: the two commits then conflict, and the engine runs the loser again on the winner's
 * count.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class AssignSerialNumberHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "assignSerialNumber";

    /** The host property holding its serial number. */
    public static final String SERIAL_NUMBER_PROPERTY = "serialNumber";

    /** Where the series are counted, one child per prefix. */
    static final String COUNTERS_PATH = "/Counters";

    /** The counter property holding the last number handed out. */
    static final String LAST_PROPERTY = "last";

    /** The counter property each numbering writes anew, so that two at once conflict. */
    static final String CLAIM_PROPERTY = "claim";

    private static final String PREFIX_PARAMETER = "prefix";

    private static final String DIGITS_PARAMETER = "digits";

    /** A prefix names its series' counter node, so it is kept to characters a node name can hold as they are. */
    private static final Pattern PLAIN_PREFIX = Pattern.compile("[A-Za-z0-9_-]+");

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource host = ExecutionHost.of(context);
        if (host.getValueMap().containsKey(SERIAL_NUMBER_PROPERTY)) {
            return;
        }
        final String prefix = prefix(context.getActivity());
        final long number = claimNext(context.getResourceResolver(), prefix);
        final String serialNumber = prefix + String.format("%0" + width(context.getActivity()) + "d", number);
        VersioningUtils.checkOut(host);
        Objects.requireNonNull(host.adaptTo(ModifiableValueMap.class), "The engine can write its host")
            .put(SERIAL_NUMBER_PROPERTY, serialNumber);
        context.recordRole(host, "numbered " + serialNumber);
    }

    private static String prefix(final Activity activity) throws WorkflowDefinitionException
    {
        final String prefix = activity.get(PREFIX_PARAMETER, String.class);
        if (prefix == null || !PLAIN_PREFIX.matcher(prefix).matches()) {
            throw new WorkflowDefinitionException("The activity " + activity.getPath() + " numbers its host with "
                + "the prefix " + prefix + ", where it needs letters, digits, hyphens and underscores");
        }
        return prefix;
    }

    // How many digits the number takes at least, zero-padded: none beyond its own unless the activity says
    private static long width(final Activity activity)
    {
        final Long digits = activity.get(DIGITS_PARAMETER, Long.class);
        return digits == null || digits < 1 ? 1 : digits;
    }

    /**
     * Takes the next number of a series, counting from 1.
     *
     * @param resolver the engine's resolver, committed with the delivery
     * @param series the series, named by its prefix
     * @return the number taken
     * @throws PersistenceException when the counter cannot be written, or the counters' folder is missing
     */
    private static long claimNext(final ResourceResolver resolver, final String series) throws PersistenceException
    {
        final Resource counters = resolver.getResource(COUNTERS_PATH);
        if (counters == null) {
            throw new PersistenceException("There is no " + COUNTERS_PATH + " to count serial numbers in");
        }
        final Resource existing = counters.getChild(series);
        final Resource counter = existing != null ? existing
            : resolver.create(counters, series, Map.of("jcr:primaryType", "nt:unstructured"));
        final ModifiableValueMap count = Objects.requireNonNull(counter.adaptTo(ModifiableValueMap.class),
            "The engine can write a counter");
        final long next = count.get(LAST_PROPERTY, 0L) + 1;
        count.put(LAST_PROPERTY, next);
        count.put(CLAIM_PROPERTY, UUID.randomUUID().toString());
        return next;
    }
}
