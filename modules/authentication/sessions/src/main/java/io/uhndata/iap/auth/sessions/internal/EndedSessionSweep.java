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

import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

/**
 * Removes, once a day, the records of the sessions that ended without signing out. Signing out removes its own.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = Runnable.class,
    property = {
        "scheduler.name=iap-ended-session-sweep",
        "scheduler.expression=0 41 3 * * ?",
        "scheduler.concurrent:Boolean=false"
    })
public class EndedSessionSweep implements Runnable
{
    private final Clock clock;

    private final SessionRecords records;

    /**
     * Binds the records to sweep.
     *
     * @param records keeps track of when each session ends
     */
    @Activate
    public EndedSessionSweep(@Reference final SessionRecords records)
    {
        this(Clock.systemUTC(), records);
    }

    /**
     * Uses the given clock.
     *
     * @param clock tells the time
     * @param records keeps track of when each session ends
     */
    EndedSessionSweep(final Clock clock, final SessionRecords records)
    {
        this.clock = clock;
        this.records = records;
    }

    @Override
    public void run()
    {
        this.records.deleteExpired(this.clock.instant());
    }
}
