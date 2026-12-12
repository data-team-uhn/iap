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

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;

/**
 * The record of one parse job, as the dispatch, the callback, a stop and the sweep read and settle it. Every change
 * to a job's status goes through here, without committing.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class JobRecord
{
    private final Resource node;

    /**
     * Wraps a job's record.
     *
     * @param node the job's node under {@link ParseJob#JOBS_PATH}
     */
    JobRecord(final Resource node)
    {
        this.node = node;
    }

    /**
     * Returns the job's status. A record that says none is queued, which is how every job starts.
     *
     * @return one of the {@code ParseJob.STATUS_*} values
     */
    String getStatus()
    {
        return getProperties().get(ParseJob.PN_STATUS, ParseJob.STATUS_QUEUED);
    }

    /**
     * Whether the job is waiting to be dispatched.
     *
     * @return {@code true} for a queued job
     */
    boolean isQueued()
    {
        return ParseJob.STATUS_QUEUED.equals(getStatus());
    }

    /**
     * Whether the daemon has the job.
     *
     * @return {@code true} for an active job
     */
    boolean isActive()
    {
        return ParseJob.STATUS_ACTIVE.equals(getStatus());
    }

    /**
     * Whether the job is still waiting for its outcome.
     *
     * @return {@code true} while the job is queued or active
     */
    boolean isWaiting()
    {
        return isQueued() || isActive();
    }

    /**
     * Whether the job has ended. An ended job is final: nothing records another outcome over it.
     *
     * @return {@code true} once the job completed, failed or was stopped
     */
    boolean isSettled()
    {
        return !isWaiting();
    }

    /**
     * Whether the job completed.
     *
     * @return {@code true} for a completed job
     */
    boolean isCompleted()
    {
        return ParseJob.STATUS_COMPLETED.equals(getStatus());
    }

    /**
     * Whether a stop ended the job.
     *
     * @return {@code true} for a stopped job
     */
    boolean isStopped()
    {
        return ParseJob.STATUS_STOPPED.equals(getStatus());
    }

    /**
     * Returns the job's identifier.
     *
     * @return the identifier the record holds, or the node's name, which is the same
     */
    String getJobId()
    {
        return getProperties().get(ParseJob.PN_JOB_ID, this.node.getName());
    }

    /**
     * Returns where the job's document was staged on the shared volume.
     *
     * @return the staged path, or {@code null} when the record holds none
     */
    String getStagedPath()
    {
        return getProperties().get(ParseJob.PN_PATH, String.class);
    }

    /**
     * Returns the repository path the parse is for.
     *
     * @return the target, or {@code null} for a parse that is only polled for, or that was stopped
     */
    String getTarget()
    {
        return getProperties().get(ParseJob.PN_TARGET, String.class);
    }

    /**
     * Returns what went wrong.
     *
     * @return the error of a failed job, or {@code null}
     */
    String getError()
    {
        return getProperties().get(ParseJob.PN_ERROR, String.class);
    }

    /**
     * Returns where the Markdown the parse produced is, on the shared volume.
     *
     * @return the Markdown path of a completed job, or {@code null}
     */
    String getMarkdownPath()
    {
        final String[] outputs = getProperties().get(ParseJob.PN_OUTPUTS, new String[0]);
        return outputs.length > 0 ? outputs[0] : null;
    }

    /**
     * Returns how large the daemon measured the document to be.
     *
     * @return the token count, or {@code null} when the daemon did not say
     */
    Long getTokens()
    {
        return getProperties().get(ParseJob.PN_TOKENS, Long.class);
    }

    /**
     * Returns when the job started waiting: from the dispatch, or failing that from when it was queued. A job that
     * never reached the daemon is as lost as one that did, and it has no started time to be judged by.
     *
     * @return the moment to measure the wait from, or {@code null} when the record holds neither
     */
    Calendar getWaitingSince()
    {
        final Calendar started = getStarted();
        return started == null ? getProperties().get(ParseJob.PN_CREATED, Calendar.class) : started;
    }

    /**
     * Returns when the daemon was handed the job.
     *
     * @return the moment of the dispatch, or {@code null} before it
     */
    Calendar getStarted()
    {
        return getProperties().get(ParseJob.PN_STARTED, Calendar.class);
    }

    /**
     * Returns when the job ended.
     *
     * @return the moment it settled, or {@code null} while it waits
     */
    Calendar getFinished()
    {
        return getProperties().get(ParseJob.PN_FINISHED, Calendar.class);
    }

    /**
     * Marks the job handed to the daemon.
     *
     * @throws PersistenceException if the session cannot change the node
     */
    void markActive() throws PersistenceException
    {
        final ModifiableValueMap properties = editable();
        properties.put(ParseJob.PN_STATUS, ParseJob.STATUS_ACTIVE);
        properties.put(ParseJob.PN_STARTED, Calendar.getInstance());
    }

    /**
     * Settles the job as completed. Any error an earlier attempt left goes.
     *
     * @param markdown where the Markdown rendition is, on the shared volume
     * @param tokens how large the daemon measured the document to be, or {@code null} when it did not say
     * @throws PersistenceException if the session cannot change the node
     */
    void markCompleted(final String markdown, final Long tokens) throws PersistenceException
    {
        final ModifiableValueMap properties = settle(ParseJob.STATUS_COMPLETED);
        properties.put(ParseJob.PN_OUTPUTS, new String[] { markdown });
        if (tokens != null) {
            properties.put(ParseJob.PN_TOKENS, tokens);
        }
        properties.remove(ParseJob.PN_ERROR);
    }

    /**
     * Settles the job as failed. A failed job has no outputs to read, so any are dropped.
     *
     * @param error what went wrong, as the job's waiters will be told
     * @throws PersistenceException if the session cannot change the node
     */
    void markFailed(final String error) throws PersistenceException
    {
        final ModifiableValueMap properties = settle(ParseJob.STATUS_FAILED);
        properties.put(ParseJob.PN_ERROR, error);
        properties.remove(ParseJob.PN_OUTPUTS);
    }

    /**
     * Settles the job as stopped. Nobody waits for it any more, so the target goes, and no handler is offered the
     * job. The record stays until the sweep forgets it, so it still names the staging folder.
     *
     * @throws PersistenceException if the session cannot change the node
     */
    void markStopped() throws PersistenceException
    {
        settle(ParseJob.STATUS_STOPPED).remove(ParseJob.PN_TARGET);
    }

    private ModifiableValueMap settle(final String status) throws PersistenceException
    {
        final ModifiableValueMap properties = editable();
        properties.put(ParseJob.PN_STATUS, status);
        properties.put(ParseJob.PN_FINISHED, Calendar.getInstance());
        return properties;
    }

    private ModifiableValueMap editable() throws PersistenceException
    {
        final ModifiableValueMap properties = this.node.adaptTo(ModifiableValueMap.class);
        if (properties == null) {
            throw new PersistenceException("The job node cannot be modified");
        }
        return properties;
    }

    private ValueMap getProperties()
    {
        return this.node.getValueMap();
    }
}
