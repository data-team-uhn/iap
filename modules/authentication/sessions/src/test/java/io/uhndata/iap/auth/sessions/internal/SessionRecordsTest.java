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
package io.uhndata.iap.auth.sessions.internal;

import java.time.Duration;
import java.time.Instant;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.Map;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.wrappers.ModifiableValueMapDecorator;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.utils.testing.TestResolverFactory;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Tests for {@link SessionRecords}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class SessionRecordsTest
{
    private static final String ID = "4f1c2a9e-0000-4000-8000-000000000001";

    private static final String RECORD = SessionRecords.RECORDS_ROOT + "/" + ID;

    private static final Instant NOON = Instant.parse("2026-12-03T12:00:00Z");

    private static final Duration MINUTE = Duration.ofMinutes(1);

    private final SlingContext context = new SlingContext(ResourceResolverType.RESOURCERESOLVER_MOCK);

    private SessionRecords records;

    @BeforeEach
    void setUp()
    {
        this.context.create().resource(SessionRecords.RECORDS_ROOT);
        this.records = new SessionRecords(TestResolverFactory.serving(this.context.resourceResolver()));
    }

    @Test
    void keepsWhenANewSessionEnds()
    {
        this.records.create(ID, NOON);

        assertEquals(NOON, this.records.expiry(ID));
    }

    @Test
    void knowsNothingOfASessionItNeverRecorded()
    {
        assertNull(this.records.expiry(ID));
    }

    @Test
    void readsARecordWithoutAnEndAsEnded()
    {
        this.context.create().resource(RECORD);

        assertNull(this.records.expiry(ID));
    }

    @Test
    void refusesToBeginASessionWithoutTheRootThatRepoinitCreates()
    {
        final SessionRecords nowhere = new SessionRecords(TestResolverFactory.serving(mock(ResourceResolver.class)));

        assertThrows(IllegalStateException.class, () -> nowhere.create(ID, NOON));
    }

    @Test
    void endsEverySessionWhenTheServiceUserCannotLogIn()
    {
        final SessionRecords locked = new SessionRecords(TestResolverFactory.withoutServiceUser());

        assertThrows(IllegalStateException.class, () -> locked.create(ID, NOON));
        assertNull(locked.expiry(ID));
        assertDoesNotThrow(() -> locked.extend(ID, NOON, MINUTE));
        assertDoesNotThrow(() -> locked.delete(ID));
        assertDoesNotThrow(() -> locked.deleteExpired(NOON));
    }

    @Test
    void writesARenewalThatMovesTheEndByAStep()
    {
        this.records.create(ID, NOON);

        this.records.extend(ID, NOON.plus(MINUTE), MINUTE);

        assertEquals(NOON.plus(MINUTE), this.records.expiry(ID));
    }

    @Test
    void leavesARenewalShorterThanAStepUnwritten()
    {
        this.records.create(ID, NOON);

        this.records.extend(ID, NOON.plusSeconds(59), MINUTE);

        assertEquals(NOON, this.records.expiry(ID));
    }

    @Test
    void renewsNoSessionThatHasEnded()
    {
        this.records.extend(ID, NOON, MINUTE);

        assertNull(this.context.resourceResolver().getResource(RECORD));
    }

    @Test
    void letsARenewalLoseToAnotherChangeOfTheRecord() throws PersistenceException
    {
        final ResourceResolver resolver = mock(ResourceResolver.class);
        final Resource record = mock(Resource.class);
        final ModifiableValueMap properties =
            new ModifiableValueMapDecorator(new HashMap<>(Map.of(SessionRecords.EXPIRES_PROPERTY, at(NOON))));
        when(resolver.getResource(RECORD)).thenReturn(record);
        when(record.adaptTo(ModifiableValueMap.class)).thenReturn(properties);
        doThrow(new PersistenceException("conflict")).when(resolver).commit();

        assertDoesNotThrow(() -> new SessionRecords(TestResolverFactory.serving(resolver))
            .extend(ID, NOON.plus(MINUTE), MINUTE));
    }

    @Test
    void deletingASessionEndsIt()
    {
        this.records.create(ID, NOON);

        this.records.delete(ID);

        assertNull(this.records.expiry(ID));
        assertDoesNotThrow(() -> this.records.delete(ID));
    }

    @Test
    void reportsADeletionTheRepositoryRefuses() throws PersistenceException
    {
        final ResourceResolver resolver = mock(ResourceResolver.class);
        when(resolver.getResource(RECORD)).thenReturn(mock(Resource.class));
        doThrow(new PersistenceException("refused")).when(resolver).commit();

        assertDoesNotThrow(() -> new SessionRecords(TestResolverFactory.serving(resolver)).delete(ID));
    }

    @Test
    void sweepsAwayTheSessionsThatHaveEnded()
    {
        this.records.create("ended", NOON);
        this.records.create("live", NOON.plusSeconds(1));
        this.context.create().resource(SessionRecords.RECORDS_ROOT + "/broken");

        this.records.deleteExpired(NOON);

        assertNull(this.context.resourceResolver().getResource(SessionRecords.RECORDS_ROOT + "/ended"));
        assertNull(this.context.resourceResolver().getResource(SessionRecords.RECORDS_ROOT + "/broken"));
        assertNotNull(this.records.expiry("live"));
    }

    @Test
    void sweepsNothingWithoutTheRoot()
    {
        final SessionRecords nowhere = new SessionRecords(TestResolverFactory.serving(mock(ResourceResolver.class)));

        assertDoesNotThrow(() -> nowhere.deleteExpired(NOON));
    }

    private static Calendar at(final Instant instant)
    {
        final Calendar calendar = new GregorianCalendar();
        calendar.setTimeInMillis(instant.toEpochMilli());
        return calendar;
    }
}
