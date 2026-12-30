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
package io.uhndata.iap.submissions.internal.handlers;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.submissions.internal.SubmissionRaiser;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.api.WorkflowResult;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The service task that raises a new submission under the homepage it targets, through {@link SubmissionRaiser}.
 * The event's {@code schemaVersion}, the path of a {@code sch:SchemaVersion}, says what is being submitted against.
 * Its {@code title}, if it gives one, is the submission's title. Without one, the submission is untitled until its
 * schema version's templates name it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class CreateSubmissionHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "createSubmission";

    /** The payload entry holding the submission's title. */
    private static final String TITLE_PARAMETER = "title";

    /** The payload entry pointing at the schema version being submitted against. */
    private static final String SCHEMA_VERSION_PARAMETER = "schemaVersion";

    private final SubmissionRaiser raiser;

    /**
     * Builds the handler.
     *
     * @param raiser raises the submission
     */
    @Activate
    public CreateSubmissionHandler(@Reference final SubmissionRaiser raiser)
    {
        this.raiser = raiser;
    }

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final String title = Payloads.text(context.getEvent(), TITLE_PARAMETER);
        final String version = Payloads.requireText(context.getEvent(), SCHEMA_VERSION_PARAMETER,
            "A schemaVersion is required");
        final Resource submission = this.raiser.raise(context.getTarget(), title, version);
        context.setVariable(WorkflowResult.CREATED_PATH_VARIABLE, submission.getPath());
        context.recordRole(submission, "raised");
    }
}
