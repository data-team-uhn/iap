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

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. Records what an approval approved, as the REB approves documents rather than the submission whose
 * questions only help it review them: each document version the decision names in {@code approvedVersions}, by UUID,
 * gets an {@code approval-<requirement>} node saying which approval, when, by whom, and until when it holds, from
 * {@code validUntil}, a day such as {@code 2027-06-30}. The activity names the approval requirement in its
 * {@code requirement} property. A version approved again by the same approval has its record replaced. The end is
 * also kept on the submission, as {@code <requirement>ApprovedUntil}, to list the approved studies by it. Renewal
 * reminders and closing forms can be sent from these records as the end date nears.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class ApproveDocumentsHandler implements ServiceTaskHandler
{
    private static final String VERSIONS_PARAMETER = "approvedVersions";

    private static final String VALID_UNTIL = "validUntil";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    @Override
    public String getName()
    {
        return "approveDocuments";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final List<String> named = versions(context);
        if (named.isEmpty()) {
            return;
        }
        final String requirement = context.getActivity().get("requirement", String.class);
        final Calendar until = day(Payloads.requireText(context.getEvent(), VALID_UNTIL,
            "Say until when the approval holds"));
        final Map<String, Resource> versions = documentVersions(submission);
        for (final String uuid : named) {
            final Resource version = versions.get(uuid);
            if (version == null) {
                throw new InvalidPayloadException("There is no document version " + uuid + " on this submission");
            }
            final String name = "approval-" + requirement;
            final Resource earlier = version.getChild(name);
            if (earlier != null) {
                submission.getResourceResolver().delete(earlier);
            }
            final Map<String, Object> approval = new HashMap<>();
            approval.put(PRIMARY_TYPE, "nt:unstructured");
            approval.put("requirement", requirement);
            approval.put("approvedAt", Calendar.getInstance());
            approval.put("approvedBy", context.getActor());
            approval.put(VALID_UNTIL, until);
            submission.getResourceResolver().create(version, name, approval);
        }
        // On the submission too, so the approved studies can be listed by when their approval ends
        Objects.requireNonNull(submission.adaptTo(ModifiableValueMap.class), "The engine can write here")
            .put(requirement + "ApprovedUntil", until);
    }

    private static List<String> versions(final WorkflowTaskContext context)
    {
        final Object value = context.getEvent().get(VERSIONS_PARAMETER);
        if (value instanceof final String[] many) {
            return Arrays.stream(many).filter(one -> !one.isBlank()).toList();
        }
        return value instanceof final String one && !one.isBlank() ? List.of(one) : List.of();
    }

    // A day, at the start of it where the institution is
    private static Calendar day(final String text) throws InvalidPayloadException
    {
        try {
            return GregorianCalendar.from(LocalDate.parse(text).atStartOfDay(ZoneId.systemDefault()));
        } catch (final DateTimeParseException e) {
            throw new InvalidPayloadException("The approval's end is a day such as 2027-06-30, not " + text);
        }
    }

    // Every version of the submission's documents, by UUID
    private static Map<String, Resource> documentVersions(final Resource submission)
    {
        final Map<String, Resource> versions = new HashMap<>();
        for (final Resource document : submission.getChildren()) {
            if ("sub/Document".equals(document.getResourceType())) {
                for (final Resource version : document.getChildren()) {
                    if ("sub/DocumentVersion".equals(version.getResourceType())) {
                        versions.put(version.getValueMap().get("jcr:uuid", String.class), version);
                    }
                }
            }
        }
        return versions;
    }
}
