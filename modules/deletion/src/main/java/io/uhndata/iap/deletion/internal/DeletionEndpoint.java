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
package io.uhndata.iap.deletion.internal;

import java.io.IOException;

import javax.jcr.Node;

import jakarta.servlet.http.HttpServletResponse;

import org.apache.sling.api.SlingJakartaHttpServletRequest;
import org.apache.sling.api.SlingJakartaHttpServletResponse;
import org.apache.sling.api.resource.Resource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.deletion.api.DeletionException;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Answers a request to one of the deletion endpoints, with the failures they share. A resource with no JCR node gets
 * 404, and one that cannot be deleted at all gets 400 with the reason. A failure of the deletion service gets 500 with
 * a general sentence, and goes to the log and the error records, since its message is not for the caller.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class DeletionEndpoint
{
    private static final Logger LOGGER = LoggerFactory.getLogger(DeletionEndpoint.class);

    private static final String FAILURE_MESSAGE = "The deletion service failed. The error log has the details.";

    private final Class<?> endpoint;

    private final String operation;

    /**
     * What a failure is recorded against.
     *
     * @param endpoint the servlet answering the request
     * @param operation what the servlet does, such as {@code purge}
     */
    DeletionEndpoint(final Class<?> endpoint, final String operation)
    {
        this.endpoint = endpoint;
        this.operation = operation;
    }

    /**
     * Runs the endpoint's own work on the requested resource, and answers whatever failure it ends in.
     *
     * @param request the request, whose resource is the one deleted or examined
     * @param response the response, which the work writes its own answer into
     * @param work the call to the deletion service, and the answer to its result
     * @throws IOException if the response's body cannot be written
     */
    void answer(final SlingJakartaHttpServletRequest request, final SlingJakartaHttpServletResponse response,
        final Work work) throws IOException
    {
        final Resource resource = request.getResource();
        if (resource.adaptTo(Node.class) == null) {
            DeletionResponses.send(response, HttpServletResponse.SC_NOT_FOUND, "missing", "Not a repository resource");
            return;
        }
        try {
            work.run(resource);
        } catch (final IllegalArgumentException e) {
            DeletionResponses.send(response, HttpServletResponse.SC_BAD_REQUEST, "invalid", e.getMessage());
        } catch (final DeletionException e) {
            LOGGER.warn("The {} of {} failed: {}", this.operation, resource.getPath(), e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(this.endpoint, this.operation)
                .about(resource)
                .actingFor(request.getRemoteUser()));
            DeletionResponses.send(response, HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "failed", FAILURE_MESSAGE);
        }
    }

    /**
     * An endpoint's own work on the requested resource.
     *
     * @since 0.1.0
     */
    @FunctionalInterface
    interface Work
    {
        /**
         * Asks the deletion service and writes the answer.
         *
         * @param resource the requested resource, which has a JCR node
         * @throws IOException if the response's body cannot be written
         * @throws DeletionException if the deletion service fails
         */
        void run(Resource resource) throws IOException, DeletionException;
    }
}
