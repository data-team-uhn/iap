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
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Function;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.documents.api.DocumentLimits;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Where the document daemon listens and how to call it. Every component that calls the daemon reads these settings
 * from the one shared configuration, {@link #DAEMON_PID}, so they are set in one place.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class DaemonConnection
{
    /** The PID of the shared configuration that every component calling the daemon reads. */
    static final String DAEMON_PID = "io.uhndata.iap.documents.internal.DaemonConnection";

    /** Where the daemon listens when no {@code daemonUrl} is configured. */
    static final String DEFAULT_URL = "http://localhost:18765";

    /** How many seconds to wait for the daemon to answer when no {@code responseTimeout} is configured. */
    static final long DEFAULT_RESPONSE_TIMEOUT_SECONDS = 30;

    /** How long to wait for the daemon to accept a connection. */
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);

    private static final Set<String> WEB_SCHEMES = Set.of("http", "https");

    private static final Logger LOGGER = LoggerFactory.getLogger(DaemonConnection.class);

    private final String url;

    private final Duration responseTimeout;

    private final String authorization;

    private final HttpClient client = HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build();

    private DaemonConnection(final String url, final Duration responseTimeout, final String authorization)
    {
        this.url = url;
        this.responseTimeout = responseTimeout;
        this.authorization = authorization;
    }

    /**
     * Reads the daemon settings from the shared configuration.
     *
     * @param configuration the shared configuration
     * @param environment returns an environment variable by name, or {@code null} when it is not set
     * @return the settings; a blank or unusable URL, or a timeout of zero or less, gets its default, and with no
     *         token set no {@code Authorization} header is sent
     */
    static DaemonConnection read(final DaemonConnectionConfiguration configuration,
        final Function<String, String> environment)
    {
        final String token = TextSetting.resolve(configuration.daemonToken(),
            environment.apply(ParseJob.DAEMON_TOKEN_VARIABLE));
        return new DaemonConnection(readUrl(configuration.daemonUrl()),
            Duration.ofSeconds(PositiveSetting.read(configuration.responseTimeout(),
                DEFAULT_RESPONSE_TIMEOUT_SECONDS, "responseTimeout", DaemonConnection.class)),
            token.isEmpty() ? null : "Bearer " + token);
    }

    /**
     * Reads the daemon's URL. A URL the requests could not be built from would fail every call, so it is reported
     * and replaced by the default.
     *
     * @param configured the configured URL, may be {@code null} or blank when unset
     * @return an http or https URL with a host, without a trailing slash
     */
    private static String readUrl(final String configured)
    {
        if (configured == null || configured.isBlank()) {
            return DEFAULT_URL;
        }
        final String url = configured.trim().replaceAll("/+$", "");
        if (isUsable(url)) {
            return url;
        }
        // The value itself is not logged: a URL can carry credentials
        LOGGER.warn("Ignoring a daemonUrl that is not an http or https URL with a host; using {}", DEFAULT_URL);
        ErrorLogger.logProblem("The document daemon URL is not an http or https URL with a host",
            ErrorContext.of(DaemonConnection.class, "read"));
        return DEFAULT_URL;
    }

    private static boolean isUsable(final String url)
    {
        try {
            final URI uri = new URI(url);
            return WEB_SCHEMES.contains(uri.getScheme()) && uri.getHost() != null;
        } catch (final URISyntaxException e) {
            return false;
        }
    }

    /**
     * Sends a request to the daemon and waits for its whole answer. The request's own timeout stops once the
     * headers arrive, so the wait is bounded here as well, and a daemon that stalls mid-body cannot hold the caller.
     *
     * @param request the request, from {@link #buildPostRequest}
     * @return the daemon's response
     * @throws HttpTimeoutException if the answer does not arrive within the response timeout
     * @throws IOException if the daemon cannot be reached
     * @throws InterruptedException if the wait is interrupted
     */
    HttpResponse<String> send(final HttpRequest request) throws IOException, InterruptedException
    {
        final CompletableFuture<HttpResponse<String>> exchange = sendAsync(request);
        try {
            return exchange.get(this.responseTimeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (final TimeoutException e) {
            throw new HttpTimeoutException("The daemon did not answer within " + this.responseTimeout.toSeconds()
                + " seconds");
        } catch (final ExecutionException e) {
            throw asIOException(e.getCause());
        } finally {
            exchange.cancel(true);
        }
    }

    /**
     * Returns why an exchange failed, as the I/O failure the callers handle.
     *
     * @param failure what the exchange completed with
     * @return the failure itself when it is one, or one wrapping it
     */
    static IOException asIOException(final Throwable failure)
    {
        return failure instanceof final IOException io ? io : new IOException(failure);
    }

    /**
     * Sends a request to the daemon without waiting for its answer.
     *
     * @param request the request, from {@link #buildPostRequest}
     * @return the daemon's response, when it arrives
     */
    CompletableFuture<HttpResponse<String>> sendAsync(final HttpRequest request)
    {
        return this.client.sendAsync(request, HttpResponse.BodyHandlers.ofString());
    }

    /**
     * Builds the request handing the daemon a document to parse. It names no callback: the daemon POSTs outcomes to
     * the URL in its own configuration. A destination sent here would let anyone able to reach the daemon's
     * unauthenticated port name one, and be handed the shared token with it. The limits are sent so the daemon
     * applies the configured ones, under its own.
     *
     * @param jobId the job the daemon's callback names
     * @param path the document to parse, as the daemon sees it
     * @param limits the configured document limits
     * @return the request
     */
    HttpRequest buildParseRequest(final String jobId, final String path, final DocumentLimits limits)
    {
        return buildPostRequest("/parse?path=" + URLEncoder.encode(path, StandardCharsets.UTF_8) + "&job_id="
            + URLEncoder.encode(jobId, StandardCharsets.UTF_8)
            + "&max_bytes=" + limits.getMaxFileSize()
            + "&max_pages=" + limits.getMaxPdfPages()
            + "&max_expanded_bytes=" + limits.getMaxUnzippedSize());
    }

    /**
     * Builds the request asking the daemon to drop a parse.
     *
     * @param jobId the job to drop
     * @return the request
     */
    HttpRequest buildCancelRequest(final String jobId)
    {
        return buildPostRequest("/cancel?job_id=" + URLEncoder.encode(jobId, StandardCharsets.UTF_8));
    }

    /**
     * Builds a POST to the daemon with no body, the response timeout, and the token when one is set.
     *
     * @param pathAndQuery the part after the base URL, already encoded, for example {@code /cancel?job_id=...}
     * @return the request
     */
    HttpRequest buildPostRequest(final String pathAndQuery)
    {
        final HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(this.url + pathAndQuery))
            .timeout(this.responseTimeout)
            .POST(HttpRequest.BodyPublishers.noBody());
        if (this.authorization != null) {
            request.header("Authorization", this.authorization);
        }
        return request.build();
    }

    /**
     * Returns where the daemon listens.
     *
     * @return the base URL, without a trailing slash
     */
    String getUrl()
    {
        return this.url;
    }
}
