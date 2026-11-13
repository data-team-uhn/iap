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
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.function.Function;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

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
     * Reads the daemon settings from a component's configuration.
     *
     * @param configuration the component configuration, see {@link DaemonConnectionConfiguration}
     * @param environment returns an environment variable by name, or {@code null} when it is not set
     * @return the settings; a missing or unusable URL or timeout gets its default, and with no token set no
     *         {@code Authorization} header is sent
     */
    static DaemonConnection read(final Map<String, Object> configuration, final Function<String, String> environment)
    {
        final String configured = String.valueOf(configuration.getOrDefault("daemonUrl", DEFAULT_URL));
        final String url = (configured.isBlank() ? DEFAULT_URL : configured).replaceAll("/+$", "");
        final String token = TokenSetting.resolve(configuration, ParseJob.DAEMON_TOKEN_PROPERTY,
            environment.apply(ParseJob.DAEMON_TOKEN_VARIABLE));
        return new DaemonConnection(url, readResponseTimeout(configuration.get("responseTimeout")),
            token.isEmpty() ? null : "Bearer " + token);
    }

    /**
     * Reads the response timeout.
     *
     * @param configured the configured number of seconds, may be {@code null}
     * @return the timeout; the default when it is missing, not a number, or not positive
     */
    private static Duration readResponseTimeout(final Object configured)
    {
        if (configured == null) {
            return Duration.ofSeconds(DEFAULT_RESPONSE_TIMEOUT_SECONDS);
        }
        try {
            final long seconds = Long.parseLong(String.valueOf(configured));
            return Duration.ofSeconds(seconds > 0 ? seconds : DEFAULT_RESPONSE_TIMEOUT_SECONDS);
        } catch (final NumberFormatException e) {
            LOGGER.warn("Ignoring non-numeric responseTimeout: {}", configured);
            ErrorLogger.logProblem("Ignoring a non-numeric responseTimeout for the document daemon",
                ErrorContext.of(DaemonConnection.class, "read").with("responseTimeout", configured));
            return Duration.ofSeconds(DEFAULT_RESPONSE_TIMEOUT_SECONDS);
        }
    }

    /**
     * Sends a request to the daemon and waits for its answer.
     *
     * @param request the request, from {@link #buildPostRequest}
     * @return the daemon's response
     * @throws IOException if the daemon cannot be reached
     * @throws InterruptedException if the wait is interrupted
     */
    HttpResponse<String> send(final HttpRequest request) throws IOException, InterruptedException
    {
        return this.client.send(request, HttpResponse.BodyHandlers.ofString());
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
