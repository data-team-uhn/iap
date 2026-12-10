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
import java.net.ConnectException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import com.sun.net.httpserver.HttpServer;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link DaemonConnection}.
 *
 * @version $Id$
 * @since 0.1.0
 */
class DaemonConnectionTest
{
    private static final Duration DEFAULT_TIMEOUT =
        Duration.ofSeconds(DaemonConnection.DEFAULT_RESPONSE_TIMEOUT_SECONDS);

    private static final String LOCALHOST = "127.0.0.1";

    @Test
    void worksWithNothingConfigured()
    {
        final DaemonConnection daemon = read(TestDaemonSettings.DEFAULTS);

        assertEquals(DaemonConnection.DEFAULT_URL, daemon.getUrl());
        assertEquals(DEFAULT_TIMEOUT, getTimeout(daemon));
        assertNull(getAuthorization(daemon));
    }

    @Test
    void trimsTrailingSlashesFromTheUrl()
    {
        assertEquals("http://docling:9999", read(TestDaemonSettings.DEFAULTS.withUrl(" http://docling:9999// "))
            .getUrl());
    }

    @Test
    void usesTheDefaultForAnUnsetUrl()
    {
        assertEquals(DaemonConnection.DEFAULT_URL, read(TestDaemonSettings.DEFAULTS.withUrl(" ")).getUrl());
        assertEquals(DaemonConnection.DEFAULT_URL, read(TestDaemonSettings.DEFAULTS.withUrl(null)).getUrl());
    }

    // Every request would fail to build, so the dispatch and the stop could not reach the daemon at all
    @Test
    void reportsAndReplacesAnUnusableUrl()
    {
        final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);
        ErrorLogger.setService(recorder);
        try {
            assertEquals(DaemonConnection.DEFAULT_URL, read(TestDaemonSettings.DEFAULTS.withUrl("docling:18765"))
                .getUrl());
            assertEquals(DaemonConnection.DEFAULT_URL, read(TestDaemonSettings.DEFAULTS.withUrl("ftp://docling"))
                .getUrl());
            assertEquals(DaemonConnection.DEFAULT_URL, read(TestDaemonSettings.DEFAULTS.withUrl("http:/docling"))
                .getUrl());
            assertEquals(DaemonConnection.DEFAULT_URL, read(TestDaemonSettings.DEFAULTS.withUrl("http://doc ling"))
                .getUrl());
        } finally {
            ErrorLogger.unsetService(recorder);
        }
        Mockito.verify(recorder, Mockito.times(4)).logProblem(Mockito.any(), Mockito.any());
    }

    @Test
    void acceptsAnHttpsUrl()
    {
        assertEquals("https://docling", read(TestDaemonSettings.DEFAULTS.withUrl("https://docling")).getUrl());
    }

    @Test
    void readsAPositiveTimeout()
    {
        assertEquals(Duration.ofSeconds(5), getTimeout(read(TestDaemonSettings.DEFAULTS.withTimeout(5))));
    }

    // A request refuses a zero timeout, so zero must not get through either
    @Test
    void reportsAndReplacesATimeoutOfZeroOrLess()
    {
        final ErrorLoggerService recorder = Mockito.mock(ErrorLoggerService.class);
        ErrorLogger.setService(recorder);
        try {
            assertEquals(DEFAULT_TIMEOUT, getTimeout(read(TestDaemonSettings.DEFAULTS.withTimeout(0))));
            assertEquals(DEFAULT_TIMEOUT, getTimeout(read(TestDaemonSettings.DEFAULTS.withTimeout(-1))));
        } finally {
            ErrorLogger.unsetService(recorder);
        }
        Mockito.verify(recorder, Mockito.times(2)).logProblem(Mockito.any(), Mockito.any());
    }

    @Test
    void prefersTheConfiguredTokenOverTheEnvironment()
    {
        final DaemonConnection daemon = DaemonConnection.read(TestDaemonSettings.DEFAULTS.withDaemonToken(" mine "),
            name -> "from-environment");

        assertEquals("Bearer mine", getAuthorization(daemon));
    }

    @Test
    void fallsBackToTheEnvironmentToken()
    {
        final DaemonConnection daemon = DaemonConnection.read(TestDaemonSettings.DEFAULTS,
            name -> ParseJob.DAEMON_TOKEN_VARIABLE.equals(name) ? " from-environment " : null);

        assertEquals("Bearer from-environment", getAuthorization(daemon));
    }

    @Test
    void sendsNoTokenWhenTheEnvironmentHoldsOnlySpaces()
    {
        assertNull(getAuthorization(DaemonConnection.read(TestDaemonSettings.DEFAULTS, name -> "  ")));
    }

    @Test
    void buildsAPostCarryingTheTimeoutAndTheToken()
    {
        final HttpRequest request = read(TestDaemonSettings.DEFAULTS.withUrl("http://docling:9999/").withTimeout(5)
            .withDaemonToken("secret")).buildPostRequest("/parse?path=x");

        assertEquals("POST", request.method());
        assertEquals("http://docling:9999/parse?path=x", request.uri().toString());
        assertEquals(Duration.ofSeconds(5), request.timeout().orElseThrow());
        assertEquals("Bearer secret", request.headers().firstValue("Authorization").orElseThrow());
    }

    @Test
    void buildsAPostWithNoTokenWhenTheDaemonNeedsNone()
    {
        final HttpRequest request = read(TestDaemonSettings.DEFAULTS).buildPostRequest("/parse?path=x");

        assertTrue(request.headers().firstValue("Authorization").isEmpty());
    }

    @Test
    void buildsTheCancelOfAJob()
    {
        assertEquals("http://docling:9999/cancel?job_id=a+b%2F", read(TestDaemonSettings.DEFAULTS
            .withUrl("http://docling:9999")).buildCancelRequest("a b/").uri().toString());
    }

    @Test
    void sendsARequestAndReadsTheWholeAnswer() throws Exception
    {
        final HttpServer server = HttpServer.create(new InetSocketAddress(LOCALHOST, 0), 0);
        server.createContext("/parse", exchange -> {
            final byte[] body = "{\"status\": \"queued\"}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(202, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
        try {
            final DaemonConnection daemon = read(TestDaemonSettings.DEFAULTS.withUrl(urlOf(server)));

            final HttpResponse<String> response = daemon.send(daemon.buildPostRequest("/parse"));

            assertEquals(202, response.statusCode());
            assertEquals("{\"status\": \"queued\"}", response.body());
        } finally {
            server.stop(0);
        }
    }

    // The request's own timeout stops at the headers, so only the bound around the whole exchange catches this
    @Test
    void givesUpOnAnAnswerThatStallsAfterItsHeaders() throws Exception
    {
        final CountDownLatch release = new CountDownLatch(1);
        final HttpServer server = HttpServer.create(new InetSocketAddress(LOCALHOST, 0), 0);
        server.createContext("/parse", exchange -> {
            exchange.sendResponseHeaders(200, 0);
            final OutputStream out = exchange.getResponseBody();
            out.write('{');
            out.flush();
            awaitQuietly(release);
            exchange.close();
        });
        server.start();
        try {
            final DaemonConnection daemon = read(TestDaemonSettings.DEFAULTS.withUrl(urlOf(server)).withTimeout(1));

            assertThrows(HttpTimeoutException.class, () -> daemon.send(daemon.buildPostRequest("/parse")));
        } finally {
            release.countDown();
            server.stop(0);
        }
    }

    @Test
    void reportsADaemonThatIsNotListening() throws Exception
    {
        final int port;
        try (ServerSocket socket = new ServerSocket(0)) {
            port = socket.getLocalPort();
        }
        final DaemonConnection daemon = read(TestDaemonSettings.DEFAULTS.withUrl("http://" + LOCALHOST + ":" + port));

        assertThrows(ConnectException.class, () -> daemon.send(daemon.buildPostRequest("/parse")));
    }

    @Test
    void passesAnIoFailureOnAsItIs()
    {
        final IOException failure = new IOException("gone");

        assertSame(failure, DaemonConnection.asIOException(failure));
    }

    @Test
    void wrapsAnyOtherFailureAsAnIoFailure()
    {
        final IllegalStateException failure = new IllegalStateException("odd");

        assertSame(failure, DaemonConnection.asIOException(failure).getCause());
    }

    private static DaemonConnection read(final TestDaemonSettings settings)
    {
        return DaemonConnection.read(settings, name -> null);
    }

    private static String urlOf(final HttpServer server)
    {
        return "http://" + LOCALHOST + ":" + server.getAddress().getPort();
    }

    private static void awaitQuietly(final CountDownLatch latch)
    {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (final InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** The timeout the daemon's requests carry. */
    private static Duration getTimeout(final DaemonConnection daemon)
    {
        return daemon.buildPostRequest("/parse").timeout().orElseThrow();
    }

    /** The {@code Authorization} header the daemon's requests carry, or {@code null} when they carry none. */
    private static String getAuthorization(final DaemonConnection daemon)
    {
        return daemon.buildPostRequest("/parse").headers().firstValue("Authorization").orElse(null);
    }
}
