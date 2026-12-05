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

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link SeriesCounterImpl}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SeriesCounterImplTest
{
    private static final String SERIES = "IA-";

    private final SlingContext context = new SlingContext();

    private final SeriesCounterImpl counter = new SeriesCounterImpl();

    private ResourceResolver resolver;

    @BeforeEach
    void setUp()
    {
        this.context.create().resource("/Counters");
        this.resolver = this.context.resourceResolver();
    }

    @Test
    void countsANewSeriesFromOne() throws PersistenceException
    {
        assertEquals(1L, this.counter.next(this.resolver, SERIES));
        assertEquals(1L, this.counterOf("/Counters/IA-").get("last", Long.class));
    }

    @Test
    void countsOnFromTheLastNumberHandedOut() throws PersistenceException
    {
        this.context.create().resource("/Counters/IA-", "last", 41L);

        assertEquals(42L, this.counter.next(this.resolver, SERIES));
        assertEquals(43L, this.counter.next(this.resolver, SERIES));
    }

    @Test
    void countsEachSeriesApart() throws PersistenceException
    {
        this.context.create().resource("/Counters/IA-", "last", 41L);

        assertEquals(1L, this.counter.next(this.resolver, "TO-"));
        assertEquals(41L, this.counterOf("/Counters/IA-").get("last", Long.class));
    }

    @Test
    void countsTheSeriesWithoutANameOnTheFolderItself() throws PersistenceException
    {
        this.context.create().resource("/Counters/IA-", "last", 41L);

        assertEquals(1L, this.counter.next(this.resolver, ""));
        assertEquals(2L, this.counter.next(this.resolver, ""));
        assertEquals(2L, this.counterOf("/Counters").get("last", Long.class));
        assertEquals(41L, this.counterOf("/Counters/IA-").get("last", Long.class));
    }

    @Test
    void writesAClaimOfItsOwnEachTime() throws PersistenceException
    {
        this.counter.next(this.resolver, SERIES);
        final String first = this.counterOf("/Counters/IA-").get("claim", String.class);
        this.counter.next(this.resolver, SERIES);

        assertNotEquals(first, this.counterOf("/Counters/IA-").get("claim", String.class));
    }

    @Test
    void refusesANameThatCannotNameItsCounter()
    {
        assertThrows(IllegalArgumentException.class, () -> this.counter.next(this.resolver, "IA/"));
        assertNull(this.resolver.getResource("/Counters/IA"));
        assertFalse(this.counterOf("/Counters").containsKey("last"));
    }

    @Test
    void failsWithoutTheFolderTheSeriesAreCountedIn() throws PersistenceException
    {
        this.resolver.delete(this.resolver.getResource("/Counters"));

        assertThrows(PersistenceException.class, () -> this.counter.next(this.resolver, SERIES));
    }

    private ValueMap counterOf(final String path)
    {
        return this.resolver.getResource(path).getValueMap();
    }
}
