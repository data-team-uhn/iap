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
package io.uhndata.iap.counters.internal;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.jetbrains.annotations.NotNull;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.counters.api.SeriesCounter;

/**
 * Counts each series in the repository, at {@code /Counters/<series>}, and the series without a name on
 * {@code /Counters} itself, which no name can reach. The last number handed out is the counter's {@code last}.
 *
 * <p>Two callers numbering at once would read the same count and write the same next value, which the repository
 * merges silently, handing out one number twice. So each also writes a claim of its own: the two commits then
 * conflict.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = SeriesCounter.class)
public class SeriesCounterImpl implements SeriesCounter
{
    /** Where the series are counted. */
    static final String COUNTERS_PATH = "/Counters";

    /** The counter property holding the last number handed out. */
    static final String LAST_PROPERTY = "last";

    /** The counter property each number taken writes anew, so that two at once conflict. */
    static final String CLAIM_PROPERTY = "claim";

    /** A series names its counter node, so it is kept to characters a node name holds as they are. */
    private static final Pattern SERIES_NAME = Pattern.compile("[A-Za-z0-9_-]*");

    @Override
    public long next(@NotNull final ResourceResolver resolver, @NotNull final String series)
        throws PersistenceException
    {
        if (!SERIES_NAME.matcher(series).matches()) {
            throw new IllegalArgumentException("A series is named with letters, digits, hyphens and underscores, "
                + "not " + series);
        }
        final ModifiableValueMap count = Objects.requireNonNull(
            counter(resolver, series).adaptTo(ModifiableValueMap.class), "The engine can write a counter");
        final long next = count.get(LAST_PROPERTY, 0L) + 1;
        count.put(LAST_PROPERTY, next);
        count.put(CLAIM_PROPERTY, UUID.randomUUID().toString());
        return next;
    }

    private static Resource counter(final ResourceResolver resolver, final String series)
        throws PersistenceException
    {
        final Resource counters = resolver.getResource(COUNTERS_PATH);
        if (counters == null) {
            throw new PersistenceException("There is no " + COUNTERS_PATH + " to count series in");
        }
        if (series.isEmpty()) {
            return counters;
        }
        final Resource existing = counters.getChild(series);
        return existing != null ? existing
            : resolver.create(counters, series, Map.of("jcr:primaryType", "nt:unstructured"));
    }
}
