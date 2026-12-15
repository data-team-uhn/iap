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
package io.uhndata.iap.extraction.internal;

import java.util.UUID;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;

import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.InvalidStateException;

/**
 * The reading status saved on a submission, for the submission view. {@link #STATUS_RUNNING} shows a spinner;
 * the other states stop it, and the message says why.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class ExtractionStatus
{
    /** The property on the submission holding the state. */
    static final String STATUS_PROPERTY = Submission.EXTRACTION_STATUS_PROPERTY;

    /** The property on the submission holding a short message for the person looking at it. */
    static final String MESSAGE_PROPERTY = "extractionMessage";

    /**
     * The property holding the id of the job that has taken the reading. Every finished parse queues a job, so
     * this stops a second job from paying the model to read the same document again. Two racing jobs write
     * different ids, so the second commit is refused. The id also lets a job that Sling runs again after a restart
     * see that the claim is still its own. It is removed when a reading ends or gives up, when the submitter stops
     * the reading, asks to read again or clicks Next, and when new documents are sent to be parsed.
     */
    static final String READING_CLAIMED_BY_PROPERTY = "extractionReadingClaimedBy";

    /**
     * The property holding the id of the reading now going on, new each time one starts. A job carries the id it
     * was queued with, so one queued for an earlier reading and still waiting cannot take over this one.
     */
    static final String READING_ID_PROPERTY = "extractionReadingId";

    /**
     * The property holding which half of the intake the last reading was for: {@link #STEP_CHECKS} or
     * {@link #STEP_ANSWERS}. Each half ends as {@link #STATUS_DONE}, so without it a page could not tell documents
     * only checked from forms already read.
     */
    static final String STEP_PROPERTY = "extractionStep";

    /** The documents are parsed and checked; no form is read yet. */
    static final String STEP_CHECKS = "checks";

    /** The forms are read from the checked documents. */
    static final String STEP_ANSWERS = "answers";

    /** Documents are being parsed or read; answers may still appear. */
    static final String STATUS_RUNNING = Submission.READING_STATUS;

    /** A step of the reading ended without failing; the message may ask the submitter for the next step. */
    static final String STATUS_DONE = "done";

    /** Parsing or reading failed; the message says why. Runs saved by earlier steps may stay. */
    static final String STATUS_FAILED = "failed";

    /** What the view is told when the submitter stopped the reading. */
    static final String STOPPED_MESSAGE = "Reading was stopped.";

    private ExtractionStatus()
    {
        // Constants and helpers
    }

    /**
     * Removes the reading claim, so the next reading can take it.
     *
     * @param submission the submission's resource, through a session that may write it
     * @throws PersistenceException if the submission cannot be written
     */
    static void releaseClaim(final Resource submission) throws PersistenceException
    {
        releaseClaim(getProperties(submission));
    }

    /**
     * Removes the reading claim from properties already open for writing.
     *
     * @param properties the submission's properties
     */
    static void releaseClaim(final ModifiableValueMap properties)
    {
        properties.remove(READING_CLAIMED_BY_PROPERTY);
    }

    /**
     * Whether a reading of the submission is going on.
     *
     * @param submission the submission
     * @return {@code true} when its status is {@link #STATUS_RUNNING}
     */
    static boolean isRunning(final Resource submission)
    {
        return isRunning(submission.getValueMap());
    }

    /**
     * Whether a reading is going on, read from the submission's properties.
     *
     * @param properties the submission's properties
     * @return {@code true} when its status is {@link #STATUS_RUNNING}
     */
    static boolean isRunning(final ValueMap properties)
    {
        return STATUS_RUNNING.equals(properties.get(STATUS_PROPERTY, String.class));
    }

    /**
     * Whether a reading of the submission is going on, read from its model.
     *
     * @param submission the submission
     * @return {@code true} when its status is {@link #STATUS_RUNNING}
     */
    static boolean isRunning(final Submission submission)
    {
        return submission.isBeingRead();
    }

    /**
     * Saves the reading status and message on a submission.
     *
     * @param submission the submission's resource, through a session that may write it
     * @param status one of the {@code STATUS_} constants
     * @param message a short message for the person looking at it, or {@code null} to clear it
     * @throws PersistenceException if the submission cannot be written
     */
    static void recordStatus(final Resource submission, final String status, final String message)
        throws PersistenceException
    {
        final ModifiableValueMap properties = getWritableProperties(submission);
        properties.put(STATUS_PROPERTY, status);
        if (message == null) {
            properties.remove(MESSAGE_PROPERTY);
        } else {
            properties.put(MESSAGE_PROPERTY, message);
        }
    }

    /**
     * Starts a new reading: {@link #STATUS_RUNNING}, no message, no claim, and a new reading id that the jobs queued
     * for it carry. The last reading's claim is released, or it would turn the new job away.
     *
     * @param submission the submission's resource, through a session that may write it
     * @param step what the reading is for, {@link #STEP_CHECKS} or {@link #STEP_ANSWERS}
     * @return the new reading's id
     * @throws PersistenceException if the submission cannot be written
     */
    static String startReading(final Resource submission, final String step) throws PersistenceException
    {
        final ModifiableValueMap properties = getWritableProperties(submission);
        properties.put(STATUS_PROPERTY, STATUS_RUNNING);
        properties.put(STEP_PROPERTY, step);
        properties.remove(MESSAGE_PROPERTY);
        releaseClaim(properties);
        final String readingId = UUID.randomUUID().toString();
        properties.put(READING_ID_PROPERTY, readingId);
        return readingId;
    }

    /**
     * Records that the forms need no reading: {@link #STEP_ANSWERS} is {@link #STATUS_DONE} without a job. Clears the
     * message the checks left, which may ask for the category just confirmed.
     *
     * @param submission the submission's resource, through a session that may write it
     * @throws PersistenceException if the submission cannot be written
     */
    static void skipAnswers(final Resource submission) throws PersistenceException
    {
        getWritableProperties(submission).put(STEP_PROPERTY, STEP_ANSWERS);
        recordStatus(submission, STATUS_DONE, null);
    }

    /**
     * Ends the reading as {@link #STATUS_DONE} and releases the claim, so the next reading can take it.
     *
     * @param submission the submission's resource, through a session that may write it
     * @param message a short message for the person looking at it, or {@code null} to clear it
     * @throws PersistenceException if the submission cannot be written
     */
    static void endReading(final Resource submission, final String message) throws PersistenceException
    {
        releaseClaim(submission);
        recordStatus(submission, STATUS_DONE, message);
    }

    /**
     * Checks the submission out and opens its properties for writing.
     *
     * @param submission the submission's resource, through a session that may write it
     * @return the submission's properties
     * @throws PersistenceException if the submission cannot be checked out or written
     */
    static ModifiableValueMap getWritableProperties(final Resource submission) throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        return getProperties(submission);
    }

    /**
     * Checks the submission out for a job to write what it read, once sure the job still holds the reading. After a
     * Stop or a Read again the reading is someone else's, and a late result must not land on it.
     *
     * @param submission the submission's resource, through a session that may write it
     * @param jobId the job's id, which the claim holds
     * @throws InvalidStateException if the reading is no longer this job's
     * @throws PersistenceException if the submission cannot be checked out or written
     */
    static void checkOutForJob(final Resource submission, final String jobId)
        throws InvalidStateException, PersistenceException
    {
        final ModifiableValueMap properties = getWritableProperties(submission);
        if (!jobId.equals(properties.get(READING_CLAIMED_BY_PROPERTY, String.class))) {
            throw new InvalidStateException("The reading of " + submission.getPath() + " is no longer this job's");
        }
    }

    private static ModifiableValueMap getProperties(final Resource submission) throws PersistenceException
    {
        final ModifiableValueMap properties = submission.adaptTo(ModifiableValueMap.class);
        if (properties == null) {
            throw new PersistenceException("Not allowed to write the reading of " + submission.getPath());
        }
        return properties;
    }
}
