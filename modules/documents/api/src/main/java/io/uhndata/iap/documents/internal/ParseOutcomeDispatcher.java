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

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.documents.api.ParseOutcome;
import io.uhndata.iap.documents.api.ParseService;
import io.uhndata.iap.documents.spi.ParseOutcomeHandler;

/**
 * Hands a settled job's outcome to the registered {@link ParseOutcomeHandler}s. Once one of them has taken it, the
 * job's staging folder and its record go. A job queued without a target is nobody's to take, so its record stays
 * for polling.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ParseOutcomeDispatcher.class)
public class ParseOutcomeDispatcher
{
    private static final Logger LOGGER = LoggerFactory.getLogger(ParseOutcomeDispatcher.class);

    private final List<ParseOutcomeHandler> handlers = new CopyOnWriteArrayList<>();

    @Reference
    private ParseService parseService;

    /**
     * A handler came up.
     *
     * @param handler the handler
     */
    @Reference(cardinality = ReferenceCardinality.MULTIPLE, policy = ReferencePolicy.DYNAMIC)
    protected void bindHandler(final ParseOutcomeHandler handler)
    {
        this.handlers.add(handler);
    }

    /**
     * A handler went away.
     *
     * @param handler the handler
     */
    protected void unbindHandler(final ParseOutcomeHandler handler)
    {
        this.handlers.remove(handler);
    }

    /**
     * Tell the handlers how a job ended, and delete its staging folder and its record when one of them took the
     * outcome. A folder or a record that cannot be deleted keeps the record, and the sweep offers it again; the
     * handler then sees the outcome is already recorded.
     *
     * @param resolver the session the job node was read through, which is also what deletes it
     * @param jobNode the settled job, its outcome already recorded and committed
     */
    void settle(final ResourceResolver resolver, final Resource jobNode)
    {
        settle(resolver, jobNode, false);
    }

    /**
     * Offers a settled job's outcome to the handlers again, marked as offered again.
     *
     * @param resolver the session the job node was read through, which is also what deletes it
     * @param jobNode the settled job, which settled minutes ago
     */
    void settleAgain(final ResourceResolver resolver, final Resource jobNode)
    {
        settle(resolver, jobNode, true);
    }

    private void settle(final ResourceResolver resolver, final Resource jobNode, final boolean offeredAgain)
    {
        final JobRecord job = new JobRecord(jobNode);
        final String target = job.getTarget();
        if (target == null) {
            return;
        }
        final ParseOutcome outcome = describe(job, target, offeredAgain);
        LOGGER.info("Parse outcome handed over: job={} target={} succeeded={} handlers={}", outcome.jobId(),
            target, outcome.succeeded(), this.handlers.size());
        if (!isTaken(outcome)) {
            LOGGER.warn("No handler took the outcome of parse job {}; the sweep offers it again later",
                outcome.jobId());
            return;
        }
        if (!this.parseService.discardStaging(job.getStagedPath())) {
            // Not recorded: the record stays, the sweep tries again, and reports the folder if it never goes
            LOGGER.warn("The staging folder of parse job {} cannot be removed yet; its record stays",
                outcome.jobId());
            return;
        }
        try {
            resolver.delete(jobNode);
            resolver.commit();
        } catch (final PersistenceException e) {
            LOGGER.error("Cannot delete the record of parse job {}: {}", outcome.jobId(), e.getMessage(), e);
            // A failed delete left in the session would fail the caller's next commit
            resolver.revert();
        }
    }

    private boolean isTaken(final ParseOutcome outcome)
    {
        boolean taken = false;
        for (final ParseOutcomeHandler handler : this.handlers) {
            try {
                taken |= handler.handle(outcome);
            } catch (final RuntimeException e) {
                LOGGER.error("A parse outcome handler failed on job {}: {}", outcome.jobId(), e.getMessage(), e);
            }
        }
        return taken;
    }

    private static ParseOutcome describe(final JobRecord job, final String target, final boolean offeredAgain)
    {
        return new ParseOutcome(job.getJobId(), target, job.isCompleted(), job.getError(), job.getMarkdownPath(),
            job.getTokens(), offeredAgain);
    }
}
