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

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Two numbers taken at once, on a real repository, each in a session that does not see the other's count.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SeriesCounterRaceTest
{
    private static final String COUNTER = "/Counters/IA-";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final SeriesCounterImpl counter = new SeriesCounterImpl();

    private ResourceResolver first;

    private ResourceResolver second;

    @BeforeEach
    void setUp() throws PersistenceException, LoginException
    {
        this.context.create().resource(COUNTER, "last", 41L);
        this.context.resourceResolver().commit();
        final ResourceResolverFactory factory = this.context.getService(ResourceResolverFactory.class);
        this.first = factory.getServiceResourceResolver(null);
        this.second = factory.getServiceResourceResolver(null);
    }

    @AfterEach
    void tearDown()
    {
        this.first.close();
        this.second.close();
    }

    @Test
    void withoutAClaimTwoNextNumbersMergeSilently() throws PersistenceException
    {
        // Each counts on from what it read, and both write the same value
        this.first.getResource(COUNTER).adaptTo(ModifiableValueMap.class).put("last", 42L);
        this.second.getResource(COUNTER).adaptTo(ModifiableValueMap.class).put("last", 42L);
        this.first.commit();
        this.second.commit();

        assertEquals(42L, this.lastNumber());
    }

    @Test
    void theSecondConflictsAndTakesTheNextNumberWhenRunAgain() throws PersistenceException
    {
        assertEquals(42L, this.counter.next(this.first, "IA-"));
        assertEquals(42L, this.counter.next(this.second, "IA-"));
        this.first.commit();
        assertThrows(PersistenceException.class, this.second::commit);

        // As the engine runs the loser again: from a fresh view, which holds the winner's count
        this.second.revert();
        this.second.refresh();
        assertEquals(43L, this.counter.next(this.second, "IA-"));
        this.second.commit();

        assertEquals(43L, this.lastNumber());
    }

    private long lastNumber()
    {
        this.context.resourceResolver().refresh();
        return this.context.resourceResolver().getResource(COUNTER).getValueMap().get("last", Long.class);
    }
}
