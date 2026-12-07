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
package io.uhndata.iap.demo.review;

import java.util.Calendar;
import java.util.Objects;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. Records on the submission that a reviewer group approved it, or, consulting for the approving groups,
 * finished its review: it carries the activity's {@code tag}, such as {@code reb-approved}, kept alongside the other
 * groups' rather than replacing them, and the day it happened as {@code <requirement>ApprovedAt}, the activity naming
 * the approval requirement in its {@code requirement} property, so the approved studies can be listed and sorted.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class RecordApprovalHandler implements ServiceTaskHandler
{
    @Override
    public String getName()
    {
        return "recordApproval";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final String requirement = context.getActivity().get("requirement", String.class);
        final String tag = context.getActivity().get("tag", String.class);
        if (tag != null) {
            Objects.requireNonNull(submission.adaptTo(Taggable.class), "A submission can be tagged").tag(tag, false);
        }
        Objects.requireNonNull(submission.adaptTo(ModifiableValueMap.class), "The engine can write here")
            .put(requirement + "ApprovedAt", Calendar.getInstance());
    }
}
