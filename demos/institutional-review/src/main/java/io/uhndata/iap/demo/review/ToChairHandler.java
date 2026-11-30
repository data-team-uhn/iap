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

import java.util.Objects;
import java.util.Set;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.tags.models.Taggable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. The service task as the REB coordinator sends their review to the Chair, who alone decides it: the
 * submission is tagged as with the Chair, and the review keeps what the coordinator recommends, from the event's
 * {@code recommends}, {@code changes-requested} (the default) or {@code approved}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class ToChairHandler implements ServiceTaskHandler
{
    /** The review property saying what the coordinator recommends. */
    static final String RECOMMENDS_PROPERTY = "recommends";

    private static final Set<String> ALLOWED_RECOMMENDATIONS = Set.of("changes-requested", "approved");

    @Override
    public String getName()
    {
        return "toChair";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final Resource review = ChairDecisionHandler.withChair(submission);
        if (review == null) {
            throw new WorkflowDefinitionException("No review of " + submission.getPath() + " is with the Chair");
        }
        final String recommends = Objects.requireNonNullElse(Payloads.text(context.getEvent(), RECOMMENDS_PROPERTY),
            "changes-requested");
        if (!ALLOWED_RECOMMENDATIONS.contains(recommends)) {
            throw new InvalidPayloadException("The coordinator recommends changes or approval, not " + recommends);
        }
        Objects.requireNonNull(submission.adaptTo(Taggable.class), "A submission can be tagged")
            .tag(ChairDecisionHandler.WITH_CHAIR, true);
        Objects.requireNonNull(review.adaptTo(ModifiableValueMap.class), "A review can be written")
            .put(RECOMMENDS_PROPERTY, recommends);
    }
}
