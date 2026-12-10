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

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import com.sun.net.httpserver.HttpServer;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.utils.testing.TestResolverFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link DaemonCancellation}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class DaemonCancellationTest
{
    private static final String JOB_ID = "86a4c102-4b6a-4933-bc33-cc02e0e26eb7";

    private final SlingContext context = new SlingContext();

    private final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);

    private DaemonCancellation cancellation;

    private HttpRequest sent;

    private IOException sendFailure;

    private int status = 200;

    @BeforeEach
    void setUp() throws ReflectiveOperationException
    {
        ErrorLogger.setService(this.recorder);
        this.cancellation = new DaemonCancellation()
        {
            @Override
            protected CompletableFuture<HttpResponse<String>> sendAsync(final HttpRequest request)
            {
                DaemonCancellationTest.this.sent = request;
                if (DaemonCancellationTest.this.sendFailure != null) {
                    return CompletableFuture.failedFuture(DaemonCancellationTest.this.sendFailure);
                }
                @SuppressWarnings("unchecked")
                final HttpResponse<String> response = Mockito.mock(HttpResponse.class);
                Mockito.when(response.statusCode()).thenReturn(DaemonCancellationTest.this.status);
                Mockito.when(response.body()).thenReturn("{}");
                return CompletableFuture.completedFuture(response);
            }

            @Override
            protected String getEnvironmentVariable(final String name)
            {
                return null;
            }
        };
        this.cancellation.activate(TestDaemonSettings.DEFAULTS);
        TestJobs.inject(this.cancellation, "resolverFactory",
            TestResolverFactory.serving(this.context.resourceResolver()));
    }

    @AfterEach
    void tearDown()
    {
        ErrorLogger.unsetService(this.recorder);
    }

    @Test
    void asksTheDaemonToDropTheJob()
    {
        this.cancellation.cancel(JOB_ID);

        assertEquals(DaemonConnection.DEFAULT_URL + "/cancel?job_id=" + JOB_ID, this.sent.uri().toString());
        Mockito.verifyNoInteractions(this.recorder);
    }

    @Test
    void reportsADaemonThatRefuses()
    {
        this.status = 401;

        this.cancellation.cancel(JOB_ID);

        Mockito.verify(this.recorder).logProblem(Mockito.any(), Mockito.any());
    }

    @Test
    void reportsADaemonThatCannotBeReached()
    {
        this.sendFailure = new IOException("connection refused");

        this.cancellation.cancel(JOB_ID);

        Mockito.verify(this.recorder).logError(Mockito.same(this.sendFailure), Mockito.any());
        // CompletableFuture adds an exception thrown by the answer handler to this one, so none means it ran cleanly
        assertEquals(0, this.sendFailure.getSuppressed().length);
    }

    @Test
    void sendsTheSharedTimeoutAndToken()
    {
        this.cancellation.activate(TestDaemonSettings.DEFAULTS.withTimeout(5).withDaemonToken("s3cret"));

        this.cancellation.cancel(JOB_ID);

        assertEquals(Duration.ofSeconds(5), this.sent.timeout().orElseThrow());
        assertEquals("Bearer s3cret", this.sent.headers().firstValue("Authorization").orElseThrow());
    }

    @Test
    void cancelsAJobStoppedWhileItWasDispatched()
    {
        TestJobs.createJob(this.context, JOB_ID, ParseJob.STATUS_STOPPED, "/shared-docs/proposal.pdf", null);

        this.cancellation.cancelIfStopped(JOB_ID);

        assertEquals(DaemonConnection.DEFAULT_URL + "/cancel?job_id=" + JOB_ID, this.sent.uri().toString());
    }

    @Test
    void leavesAJobThatWasNotStopped()
    {
        TestJobs.createJob(this.context, JOB_ID, ParseJob.STATUS_ACTIVE, "/shared-docs/proposal.pdf", null);

        this.cancellation.cancelIfStopped(JOB_ID);

        assertNull(this.sent);
    }

    @Test
    void leavesAJobWhoseRecordIsGone()
    {
        this.cancellation.cancelIfStopped(JOB_ID);

        assertNull(this.sent);
    }

    @Test
    void recordsAStopCheckThatCannotOpenTheJobs() throws ReflectiveOperationException
    {
        TestJobs.inject(this.cancellation, "resolverFactory", TestResolverFactory.withoutServiceUser());

        this.cancellation.cancelIfStopped(JOB_ID);

        Mockito.verify(this.recorder).logError(Mockito.any(LoginException.class), Mockito.any());
        assertNull(this.sent);
    }

    @Test
    void talksRealHttpToTheDaemon() throws Exception
    {
        final HttpServer daemon = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        final CountDownLatch asked = new CountDownLatch(1);
        try {
            daemon.createContext("/cancel", exchange -> {
                final byte[] body = "{\"status\":\"unknown\"}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, body.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(body);
                }
                asked.countDown();
            });
            daemon.start();
            final DaemonCancellation real = new DaemonCancellation();
            TestJobs.inject(real, "resolverFactory", TestResolverFactory.serving(this.context.resourceResolver()));
            real.activate(TestDaemonSettings.DEFAULTS.withUrl("http://127.0.0.1:" + daemon.getAddress().getPort()));

            real.cancel(JOB_ID);

            assertTrue(asked.await(10, TimeUnit.SECONDS), "the daemon was asked");
        } finally {
            daemon.stop(0);
        }
    }
}
