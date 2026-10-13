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
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.event.jobs.Job;
import org.apache.sling.event.jobs.consumer.JobConsumer;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Modified;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.documents.api.DocumentLimits;

/**
 * Dispatches a queued document parse to the Docling daemon, without waiting for the conversion itself. The daemon is
 * asked asynchronously — {@code POST /parse?path=&job_id=}, with the configured {@code DocumentLimits} — and
 * answers "queued" right away, so no thread sits on an open connection for the minutes a conversion takes; when the
 * daemon finishes, it POSTs the outcome to {@link ParseCallbackServlet}, which records it on the job node. This
 * consumer only walks the node from {@code queued} to {@code active}: the callback endpoint takes it from there.
 *
 * <p>
 * Only a {@code queued} job is dispatched. Sling re-queues jobs it did not see finish, across a restart for instance,
 * and re-running a conversion that already completed would overwrite the outputs recorded on the node, so a job in
 * any other state is dropped untouched.
 * </p>
 *
 * <p>
 * A refused or unreachable dispatch marks the job failed and is never retried automatically
 * ({@link JobResult#CANCEL}): re-submitting through the endpoint is the retry. A dispatch that timed out may still
 * have reached the daemon, so it leaves the job {@code active}, and so does a dispatch the daemon accepted but never
 * calls back about (a daemon crash mid-parse). {@link StaleParseJobSweeper} declares such a job failed once it has
 * gone unanswered long enough. A stuck job is worse than a failed one, because a failure can be retried and a
 * spinner cannot.
 * </p>
 *
 * <p>
 * A stop can land while the dispatch is on its way, and its request to the daemon can arrive before the parse does.
 * So once the daemon has accepted a parse, the record is read again, and a job stopped meanwhile is cancelled
 * again.
 * </p>
 *
 * <p>
 * Dispatch is refused when no authorization token is configured (the shared {@code callbackToken}, or
 * {@link ParseJob#TOKEN_VARIABLE}): without it {@link ParseCallbackServlet} cannot accept the daemon's delivery, so
 * starting the parse would only leave the job hung as {@code active}. The daemon answer must itself be an async
 * accept ({@code {"job_id", "status": "queued"}}); a synchronous success body (as from an older daemon that ignores
 * {@code job_id}) is recorded as a failure instead of leaving the job waiting for a callback that will never come.
 * </p>
 *
 * <p>
 * Where the daemon POSTs outcomes is <em>not</em> sent with the dispatch: the daemon reads it from its own
 * {@code IAP_DOCLING_CALLBACK_URL}, and must be configured with the address of {@link ParseJob#CALLBACK_PATH} on this
 * app. The callback carries the shared token, and the daemon's port has no authentication, so a destination taken
 * from the request would hand that token to anyone able to reach it.
 * </p>
 *
 * <p>
 * The daemon URL, the response timeout, the daemon token and the callback token come from the shared
 * {@link DaemonConnectionConfiguration}. The timeout only covers accepting the dispatch, which is quick; the slow
 * conversion reports back through the callback.
 * </p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = JobConsumer.class, property = { JobConsumer.PROPERTY_TOPICS + "=" + ParseJob.JOB_TOPIC },
    configurationPid = DaemonConnection.DAEMON_PID)
public class ParseJobConsumer implements JobConsumer
{
    private static final Logger LOGGER = LoggerFactory.getLogger(ParseJobConsumer.class);

    @Reference
    private ResourceResolverFactory resolverFactory;

    @Reference
    private ParseOutcomeDispatcher outcomes;

    @Reference
    private DaemonCancellation cancellation;

    @Reference
    private DocumentLimits limits;

    /** Volatile, as is {@link #callbackConfigured}: job threads read it while a reconfiguration writes it. */
    private volatile DaemonConnection daemon;

    /** Whether an authorization token is configured so the daemon's delivery can be accepted. */
    private volatile boolean callbackConfigured;

    /**
     * Read the configuration, applying the defaults.
     *
     * @param configuration the shared daemon configuration
     */
    @Activate
    @Modified
    protected void activate(final DaemonConnectionConfiguration configuration)
    {
        this.daemon = DaemonConnection.read(configuration, this::getEnvironmentVariable);
        final String token = TextSetting.resolve(configuration.callbackToken(),
            getEnvironmentVariable(ParseJob.TOKEN_VARIABLE));
        this.callbackConfigured = !token.isEmpty();
        if (!this.callbackConfigured) {
            LOGGER.warn("No authorization token is configured (callbackToken or the {} environment variable);"
                + " parse jobs will be refused until one is set", ParseJob.TOKEN_VARIABLE);
        }
    }

    @Override
    public JobResult process(final Job job)
    {
        final String jobId = job.getProperty(ParseJob.PN_JOB_ID, String.class);
        if (jobId == null) {
            LOGGER.warn("Dropping a parse job without a job identifier");
            return JobResult.CANCEL;
        }
        return claim(jobId);
    }

    /**
     * Walk the job node from {@code queued} to {@code active}, then hand the parse to the daemon.
     *
     * @param jobId the identifier of the job being processed
     * @return {@link JobResult#OK} when the daemon accepted the parse, {@link JobResult#CANCEL} otherwise
     */
    private JobResult claim(final String jobId)
    {
        final String path;
        try (ResourceResolver resolver = ParseJob.openResolver(this.resolverFactory)) {
            final Resource jobNode = resolver.getResource(ParseJob.nodePath(jobId));
            if (jobNode == null) {
                LOGGER.warn("Dropping parse job {}: its job node is gone", jobId);
                return JobResult.CANCEL;
            }
            final JobRecord job = new JobRecord(jobNode);
            if (!job.isQueued()) {
                // Sling re-queues jobs it did not see finish, for instance across a restart. Dispatching again
                // would re-run a conversion that may well have completed, and its callback would overwrite the
                // outputs already recorded here, so a job past "queued" is left exactly as it is.
                LOGGER.warn("Dropping parse job {}: it is already {}", jobId, job.getStatus());
                return JobResult.CANCEL;
            }
            path = job.getStagedPath();
            job.markActive();
            resolver.commit();
        } catch (final LoginException | PersistenceException e) {
            LOGGER.error("Cannot mark parse job {} as active: {}", jobId, e.getMessage(), e);
            return JobResult.CANCEL;
        }
        return dispatchIfUsable(jobId, path);
    }

    /**
     * Check what the claimed job node turned out to say, then hand the parse to the daemon. The job is already
     * {@code active} here, so anything wrong with it is recorded as a failure rather than silently dropped.
     *
     * @param jobId the identifier of the job being processed
     * @param path the path the job node records, may be {@code null} when it holds none
     * @return {@link JobResult#OK} when the daemon accepted the parse, {@link JobResult#CANCEL} otherwise
     */
    private JobResult dispatchIfUsable(final String jobId, final String path)
    {
        if (path == null || path.isBlank()) {
            fail(jobId, "The job records no document path");
            return JobResult.CANCEL;
        }
        if (!this.callbackConfigured) {
            fail(jobId, "Authorization is not configured");
            return JobResult.CANCEL;
        }
        return dispatch(jobId, path);
    }

    /**
     * Hand the parse to the daemon and leave the job active; the daemon's callback will finish it.
     *
     * @param jobId the identifier of the job being processed
     * @param path the path of the document to parse, as seen by the daemon
     * @return {@link JobResult#OK} when the daemon accepted the parse, {@link JobResult#CANCEL} otherwise
     */
    private JobResult dispatch(final String jobId, final String path)
    {
        final long startedAt = System.nanoTime();
        try {
            final HttpResponse<String> response = send(this.daemon.buildParseRequest(jobId, path, this.limits));
            final int status = response.statusCode();
            if ((status == 200 || status == 202) && DaemonAnswer.isAsyncAccept(jobId, response.body())) {
                // The conversion itself is the daemon's; this only measures how long it took to take the work on,
                // which is what separates a busy daemon from a slow document
                LOGGER.info("Parse dispatched: job={} acceptedInMs={}", jobId,
                    (System.nanoTime() - startedAt) / 1_000_000L);
                this.cancellation.cancelIfStopped(jobId);
                return JobResult.OK;
            }
            if (status == 200 || status == 202) {
                fail(jobId,
                    "The daemon did not accept the asynchronous parse: " + DaemonAnswer.errorMessage(response.body()));
            } else {
                fail(jobId, "The daemon answered HTTP " + status + ": " + DaemonAnswer.errorMessage(response.body()));
            }
        } catch (final HttpTimeoutException e) {
            // Not a failure: the daemon may have taken the parse on anyway, so the job stays active and the callback
            // or the sweep ends it
            LOGGER.warn("The daemon did not answer the dispatch of parse job {} in time; it stays active: {}", jobId,
                e.getMessage());
            return JobResult.OK;
        } catch (final IOException | IllegalArgumentException e) {
            fail(jobId, "Calling the daemon at " + this.daemon.getUrl() + " failed: " + describe(e));
        } catch (final InterruptedException e) {
            Thread.currentThread().interrupt();
            fail(jobId, "Interrupted while waiting for the daemon");
        }
        return JobResult.CANCEL;
    }

    /**
     * Actually send the request. Overridable so that a test can stand in for the daemon.
     *
     * @param request the request to send
     * @return the raw response
     * @throws IOException if the daemon could not be reached, or stopped answering
     * @throws InterruptedException if the calling thread was interrupted while waiting for the response
     */
    protected HttpResponse<String> send(final HttpRequest request) throws IOException, InterruptedException
    {
        return this.daemon.send(request);
    }

    /**
     * Read an environment variable. Overridable so that tests can supply one without controlling the real
     * environment.
     *
     * @param name the variable to read
     * @return the value, or {@code null} when not set
     */
    protected String getEnvironmentVariable(final String name)
    {
        return System.getenv(name);
    }

    /**
     * What went wrong, for the job record. A connection that never opened comes as an exception with no
     * message at all, and "failed: null" tells nobody anything.
     *
     * @param failure what was thrown
     * @return the message, or the exception type when there is none
     */
    private static String describe(final Exception failure)
    {
        return failure.getMessage() == null ? failure.getClass().getSimpleName() : failure.getMessage();
    }

    /**
     * Record a failure on the job node.
     *
     * @param jobId the identifier of the job that failed
     * @param message what went wrong
     */
    private void fail(final String jobId, final String message)
    {
        try (ResourceResolver resolver = ParseJob.openResolver(this.resolverFactory)) {
            final Resource jobNode = resolver.getResource(ParseJob.nodePath(jobId));
            if (jobNode == null) {
                LOGGER.error("Cannot record the outcome of parse job {}: its job node is gone", jobId);
                return;
            }
            final JobRecord job = new JobRecord(jobNode);
            // A lost 202 can land here after the callback already finished the job.
            if (job.isSettled()) {
                LOGGER.warn("Parse job {} already finished; not recording dispatch failure: {}", jobId, message);
                return;
            }
            LOGGER.warn("Parse job {} failed: {}", jobId, message);
            job.markFailed(message);
            resolver.commit();
            // A job that never reached the daemon still ended, and whoever is waiting on it has to hear so
            this.outcomes.settle(resolver, jobNode);
        } catch (final LoginException | PersistenceException e) {
            LOGGER.error("Cannot record the outcome of parse job {}: {}", jobId, e.getMessage(), e);
        }
    }
}
