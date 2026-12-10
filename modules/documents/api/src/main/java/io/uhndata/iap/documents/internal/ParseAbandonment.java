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

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.documents.api.ParseControl;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Stops a parse that has not finished: marks the job record stopped, then asks the daemon to drop the parse.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ParseControl.class)
public class ParseAbandonment implements ParseControl
{
    private static final Logger LOGGER = LoggerFactory.getLogger(ParseAbandonment.class);

    /** A stop that loses to the dispatch is tried once more on the fresh record. */
    private static final int STOP_ATTEMPTS = 2;

    /**
     * What a stop found, and so what is left to do.
     *
     * @since 0.1.0
     */
    private enum Stop
    {
        /** No record: nothing names the staging folder any more. */
        GONE,
        /** The job had already ended, and keeps its outcome. */
        SETTLED,
        /** The record now says stopped. */
        STOPPED,
        /** The record could not be read, or kept changing under the stop, and is left as it is. */
        UNCHANGED
    }

    @Reference
    private ResourceResolverFactory resolverFactory;

    @Reference
    private DaemonCancellation cancellation;

    @Override
    public boolean stopParse(final String jobId)
    {
        if (!ParseJob.isJobId(jobId)) {
            return true;
        }
        final Stop stop = stop(jobId);
        if (stop == Stop.STOPPED) {
            // Sent after the record says stopped, so a queued job is never dispatched
            this.cancellation.cancel(jobId);
        }
        // A record that still exists names the folder, so the sweep deletes it, not the caller
        return stop == Stop.GONE;
    }

    private Stop stop(final String jobId)
    {
        try (ResourceResolver resolver = ParseJob.openResolver(this.resolverFactory)) {
            return stopRecord(resolver, jobId);
        } catch (final LoginException e) {
            LOGGER.error("Cannot stop parse job {}: {}", jobId, e.getMessage(), e);
            // The service user is missing, which only an administrator can fix
            ErrorLogger.logError(e, ErrorContext.of(ParseAbandonment.class, "stopParse").with("job", jobId));
            return Stop.UNCHANGED;
        }
    }

    /**
     * Marks the job record stopped and commits it. When the dispatch changed the record first, the stop is tried
     * once more on the fresh record, so the record and the daemon both end up stopped.
     *
     * @param resolver the service session the record is read through
     * @param jobId the job to stop
     * @return what the stop found
     */
    private static Stop stopRecord(final ResourceResolver resolver, final String jobId)
    {
        for (int attempt = 1; attempt <= STOP_ATTEMPTS; ++attempt) {
            final Resource jobNode = resolver.getResource(ParseJob.nodePath(jobId));
            if (jobNode == null) {
                return Stop.GONE;
            }
            final JobRecord job = new JobRecord(jobNode);
            if (job.isSettled()) {
                return Stop.SETTLED;
            }
            try {
                job.markStopped();
                resolver.commit();
                LOGGER.info("Parse stopped: job={}", jobId);
                return Stop.STOPPED;
            } catch (final PersistenceException e) {
                // A callback, the sweep or the dispatch changed the record first: a normal race, not a fault
                resolver.revert();
                resolver.refresh();
                LOGGER.info("Parse job {} changed before it could be stopped: {}", jobId, e.getMessage());
            }
        }
        return Stop.UNCHANGED;
    }
}
