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
package io.uhndata.iap.documents.api;

import org.jetbrains.annotations.NotNull;

/**
 * Stops a parse that nobody needs any more.
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface ParseControl
{
    /**
     * Stops one parse that has not finished. Call it once the change that made the parse unwanted has committed,
     * for example from {@code WorkflowTaskContext.afterCommit}: nothing undoes a stop.
     *
     * <p>A queued or active job is marked {@code stopped} and loses its target, so no handler is offered it. Then the
     * daemon is asked to drop the conversion, without waiting for its answer. The record stays until the sweep
     * forgets it, together with its staging folder.</p>
     *
     * <p>A job that already ended is left as it is, and so is one whose record cannot be read or keeps changing
     * under the stop. The daemon is asked only when the stop was recorded. A stop that loses a race with the dispatch
     * is tried once more on the fresh record. Nothing is sent for a job with no record, or for a value that is not a
     * job id.</p>
     *
     * @param jobId the id of the job to stop, as {@link ParseService#queue} returned it
     * @return {@code true} when no job record names the staging folder, so the caller should delete it;
     *         {@code false} when a record names it, or may name it, and the sweep deletes the folder with the record
     */
    boolean stopParse(@NotNull String jobId);
}
