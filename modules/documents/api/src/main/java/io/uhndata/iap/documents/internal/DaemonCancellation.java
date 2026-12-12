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

import java.net.HttpURLConnection;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.concurrent.CompletableFuture;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Modified;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.metatype.annotations.Designate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Asks the daemon to drop a parse nobody waits for any more, so it frees its only parse slot. A stop, a dispatch
 * that finds its job stopped, and the sweep giving up on a job all ask through here.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = DaemonCancellation.class, configurationPid = DaemonConnection.DAEMON_PID)
@Designate(ocd = DaemonConnectionConfiguration.class)
public class DaemonCancellation
{
    private static final Logger LOGGER = LoggerFactory.getLogger(DaemonCancellation.class);

    @Reference
    private ResourceResolverFactory resolverFactory;

    /** Volatile because callers read it on their own threads while a reconfiguration writes it. */
    private volatile DaemonConnection daemon;

    /**
     * Reads how to reach the daemon.
     *
     * @param configuration the shared daemon configuration
     */
    @Activate
    @Modified
    protected void activate(final DaemonConnectionConfiguration configuration)
    {
        this.daemon = DaemonConnection.read(configuration, this::getEnvironmentVariable);
    }

    /**
     * Asks the daemon to drop a parse, without waiting for its answer. A job the daemon does not hold is answered
     * {@code unknown}, which is not a failure.
     *
     * @param jobId the job to drop
     */
    void cancel(final String jobId)
    {
        sendAsync(this.daemon.buildCancelRequest(jobId)).whenComplete((response, error) -> {
            if (error != null) {
                LOGGER.warn("The daemon could not be asked to stop parse job {}", jobId, error);
                // The daemon is unreachable, so it may hold its parse slot for a document nobody wants
                ErrorLogger.logError(error, ErrorContext.of(DaemonCancellation.class, "cancel").with("job", jobId));
            } else if (response.statusCode() != HttpURLConnection.HTTP_OK) {
                LOGGER.warn("The daemon refused to stop parse job {}: {} {}", jobId, response.statusCode(),
                    response.body());
                // Usually a token the two sides disagree on, which only an administrator can fix
                ErrorLogger.logProblem("The document daemon refused to stop a parse",
                    ErrorContext.of(DaemonCancellation.class, "cancel").with("job", jobId)
                        .with("status", response.statusCode()));
            }
        });
    }

    /**
     * Cancels a parse the daemon just accepted, when a stop ended its job while the dispatch was on its way. The
     * stop's own request may have reached the daemon before the parse did, and found nothing to drop.
     *
     * @param jobId the job the daemon accepted
     */
    void cancelIfStopped(final String jobId)
    {
        try (ResourceResolver resolver = ParseJob.openResolver(this.resolverFactory)) {
            final Resource jobNode = resolver.getResource(ParseJob.nodePath(jobId));
            if (jobNode != null && new JobRecord(jobNode).isStopped()) {
                LOGGER.info("Parse job {} was stopped while it was dispatched; cancelling it again", jobId);
                cancel(jobId);
            }
        } catch (final LoginException e) {
            LOGGER.error("Cannot check whether parse job {} was stopped while it was dispatched", jobId, e);
            // The service user is missing, which only an administrator can fix
            ErrorLogger.logError(e, ErrorContext.of(DaemonCancellation.class, "cancelIfStopped").with("job", jobId));
        }
    }

    /**
     * Sends the cancel request. Tests override this to stand in for the daemon.
     *
     * @param request the request to send
     * @return the daemon's response, when it arrives
     */
    protected CompletableFuture<HttpResponse<String>> sendAsync(final HttpRequest request)
    {
        return this.daemon.sendAsync(request);
    }

    /**
     * Reads an environment variable. Tests override this to supply one.
     *
     * @param name the variable to read
     * @return the value, or {@code null} when it is not set
     */
    protected String getEnvironmentVariable(final String name)
    {
        return System.getenv(name);
    }
}
