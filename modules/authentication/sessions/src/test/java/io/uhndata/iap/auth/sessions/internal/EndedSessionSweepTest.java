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

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/**
 * Tests for {@link EndedSessionSweep}.
 *
 * @version $Id$
 */
class EndedSessionSweepTest
{
    @Test
    void sweepsTheSessionsEndedByNow()
    {
        final Instant now = Instant.parse("2026-12-03T03:41:00Z");
        final SessionRecords records = mock(SessionRecords.class);

        new EndedSessionSweep(Clock.fixed(now, ZoneOffset.UTC), records).run();

        verify(records).deleteExpired(now);
    }

    @Test
    void tellsTheTimeByTheSystemClock()
    {
        assertDoesNotThrow(() -> new EndedSessionSweep(mock(SessionRecords.class)).run());
    }
}
