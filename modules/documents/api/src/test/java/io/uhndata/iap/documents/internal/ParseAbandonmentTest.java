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
package io.uhndata.iap.documents.internal;

import java.util.Calendar;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.api.resource.ValueMap;
import org.apache.sling.api.wrappers.ResourceResolverWrapper;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.utils.testing.TestResolverFactory;

import static io.uhndata.iap.utils.testing.TestResolverFactory.serving;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link ParseAbandonment}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class ParseAbandonmentTest
{
    private static final String JOB_ID = "86a4c102-4b6a-4933-bc33-cc02e0e26eb7";

    private static final String DOCUMENT = "/shared-docs/proposal.pdf";

    private static final String TARGET = "/Submissions/ab/cd/ef/aRequest/d1/v1/file";

    private final SlingContext context = new SlingContext();

    private final DaemonCancellation cancellation = Mockito.mock(DaemonCancellation.class);

    private ParseAbandonment abandonment;

    @BeforeEach
    void setUp() throws Exception
    {
        this.abandonment = new ParseAbandonment();
        inject(this.abandonment, TestResolverFactory.serving(this.context.resourceResolver()));
        TestJobs.inject(this.abandonment, "cancellation", this.cancellation);
    }

    @Test
    void marksAnOpenParseStopped()
    {
        createJob(ParseJob.STATUS_QUEUED);

        this.abandonment.stopParse(JOB_ID);

        final ValueMap stopped = getRecord();
        assertEquals(ParseJob.STATUS_STOPPED, stopped.get(ParseJob.PN_STATUS, String.class));
        assertNull(stopped.get(ParseJob.PN_ERROR, String.class));
        assertNotNull(stopped.get(ParseJob.PN_FINISHED, Calendar.class));
    }

    // Nobody waits for a stopped parse, so no handler is offered it, and the sweep deletes the folder with the record
    @Test
    void dropsTheTargetAndKeepsTheRecord()
    {
        createJob(ParseJob.STATUS_ACTIVE);

        assertFalse(this.abandonment.stopParse(JOB_ID), "the record still names the folder");

        assertNull(getRecord().get(ParseJob.PN_TARGET, String.class));
        assertEquals(DOCUMENT, getRecord().get(ParseJob.PN_PATH, String.class));
    }

    // Marked first, so a dispatch that comes later finds the job stopped and does not send it
    @Test
    void marksTheRecordBeforeAskingTheDaemon()
    {
        createJob(ParseJob.STATUS_QUEUED);
        final AtomicReference<String> statusWhenAsked = new AtomicReference<>();
        Mockito.doAnswer(call -> {
            statusWhenAsked.set(getRecord().get(ParseJob.PN_STATUS, String.class));
            return null;
        }).when(this.cancellation).cancel(JOB_ID);

        this.abandonment.stopParse(JOB_ID);

        assertEquals(ParseJob.STATUS_STOPPED, statusWhenAsked.get());
    }

    @Test
    void leavesAFinishedParseForItsCallback()
    {
        createJob(ParseJob.STATUS_COMPLETED);

        assertFalse(this.abandonment.stopParse(JOB_ID), "the folder is not the caller's to remove");

        assertEquals(ParseJob.STATUS_COMPLETED, getRecord().get(ParseJob.PN_STATUS, String.class));
        Mockito.verifyNoInteractions(this.cancellation);
    }

    @Test
    void leavesAFailureTheDaemonAlreadyReported()
    {
        createJob(ParseJob.STATUS_FAILED).put(ParseJob.PN_ERROR, "The daemon answered HTTP 500");

        assertFalse(this.abandonment.stopParse(JOB_ID));

        assertEquals("The daemon answered HTTP 500", getRecord().get(ParseJob.PN_ERROR, String.class));
        Mockito.verifyNoInteractions(this.cancellation);
    }

    // The dispatch marked the job active between the read and the commit: a normal race, so no error is logged
    @Test
    void triesTheStopAgainWhenTheDispatchChangedTheRecordFirst() throws Exception
    {
        createJob(ParseJob.STATUS_QUEUED);
        this.context.resourceResolver().commit();
        final AtomicInteger commits = new AtomicInteger();
        inject(this.abandonment, serving(new ResourceResolverWrapper(this.context.resourceResolver())
        {
            @Override
            public void commit() throws PersistenceException
            {
                if (commits.incrementAndGet() == 1) {
                    throw new PersistenceException("the dispatch changed it first");
                }
                super.commit();
            }

            @Override
            public void revert()
            {
                restoreRecord(ParseJob.STATUS_ACTIVE);
            }
        }));

        assertFalse(this.abandonment.stopParse(JOB_ID), "the record still names the folder");

        assertEquals(2, commits.get());
        assertEquals(ParseJob.STATUS_STOPPED, getRecord().get(ParseJob.PN_STATUS, String.class));
        Mockito.verify(this.cancellation).cancel(JOB_ID);
    }

    // The callback recorded an outcome between the read and the commit, so the daemon has nothing to drop
    @Test
    void sendsNoCancelWhenACallbackSettledTheJobFirst() throws Exception
    {
        createJob(ParseJob.STATUS_ACTIVE);
        this.context.resourceResolver().commit();
        inject(this.abandonment, serving(new ResourceResolverWrapper(this.context.resourceResolver())
        {
            @Override
            public void commit() throws PersistenceException
            {
                throw new PersistenceException("the callback changed it first");
            }

            @Override
            public void revert()
            {
                restoreRecord(ParseJob.STATUS_COMPLETED);
            }
        }));

        assertFalse(this.abandonment.stopParse(JOB_ID), "the folder is not the caller's to remove");

        assertEquals(ParseJob.STATUS_COMPLETED, getRecord().get(ParseJob.PN_STATUS, String.class));
        Mockito.verifyNoInteractions(this.cancellation);
    }

    // The parse then finishes and is recorded as usual, rather than dropped by the daemon with nothing to say so
    @Test
    void sendsNoCancelWhenTheStopCannotBeRecorded() throws Exception
    {
        createJob(ParseJob.STATUS_ACTIVE);
        this.context.resourceResolver().commit();
        final AtomicBoolean reverted = new AtomicBoolean();
        inject(this.abandonment, serving(new ResourceResolverWrapper(this.context.resourceResolver())
        {
            @Override
            public void commit() throws PersistenceException
            {
                throw new PersistenceException("the record keeps changing");
            }

            @Override
            public void revert()
            {
                reverted.set(true);
                restoreRecord(ParseJob.STATUS_ACTIVE);
            }
        }));
        final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);
        ErrorLogger.setService(recorder);
        try {
            assertFalse(this.abandonment.stopParse(JOB_ID), "the record still names the folder");

            Mockito.verifyNoInteractions(recorder);
        } finally {
            ErrorLogger.unsetService(recorder);
        }
        Mockito.verifyNoInteractions(this.cancellation);
        assertTrue(reverted.get(), "nothing half written is left in the session");
    }

    @Test
    void ignoresSomethingThatIsNotAJob()
    {
        assertTrue(this.abandonment.stopParse("not-a-uuid"));

        Mockito.verifyNoInteractions(this.cancellation);
    }

    // No record names the folder any more, so the caller deletes it, and there is nothing to stop
    @Test
    void handsTheFolderBackWhenTheRecordIsAlreadyGone()
    {
        assertTrue(this.abandonment.stopParse(JOB_ID));

        Mockito.verifyNoInteractions(this.cancellation);
    }

    @Test
    void recordsTheFailureWhenTheJobsCannotBeOpened() throws Exception
    {
        inject(this.abandonment, TestResolverFactory.withoutServiceUser());
        createJob(ParseJob.STATUS_QUEUED);
        final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);
        ErrorLogger.setService(recorder);
        try {
            assertFalse(this.abandonment.stopParse(JOB_ID), "unknown, so the folder is not the caller's to remove");

            Mockito.verify(recorder).logError(Mockito.any(LoginException.class), Mockito.any());
        } finally {
            ErrorLogger.unsetService(recorder);
        }
        Mockito.verifyNoInteractions(this.cancellation);
        assertEquals(ParseJob.STATUS_QUEUED, getRecord().get(ParseJob.PN_STATUS, String.class));
    }

    private ModifiableValueMap createJob(final String jobStatus)
    {
        return TestJobs.createJob(this.context, JOB_ID, jobStatus, DOCUMENT, TARGET)
            .adaptTo(ModifiableValueMap.class);
    }

    // The mock resolver's revert keeps the change, where Oak drops it, so the record is put back by hand
    private void restoreRecord(final String jobStatus)
    {
        final ModifiableValueMap record = this.context.resourceResolver().getResource(ParseJob.nodePath(JOB_ID))
            .adaptTo(ModifiableValueMap.class);
        record.put(ParseJob.PN_STATUS, jobStatus);
        record.put(ParseJob.PN_TARGET, TARGET);
    }

    private ValueMap getRecord()
    {
        return this.context.resourceResolver().getResource(ParseJob.nodePath(JOB_ID)).getValueMap();
    }

    private static void inject(final ParseAbandonment target, final ResourceResolverFactory factory)
        throws ReflectiveOperationException
    {
        TestJobs.inject(target, "resolverFactory", factory);
    }
}
