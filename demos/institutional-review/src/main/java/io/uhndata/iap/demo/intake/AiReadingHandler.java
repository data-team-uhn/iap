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
package io.uhndata.iap.demo.intake;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import jakarta.json.JsonObject;
import jakarta.json.JsonValue;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. The demo's mock of the AI reading a new submission's protocol: what the AI read for each answer, as the
 * seed has it for the demo study the protocol is of, written as the extraction runs a real reading writes, each on
 * its answer, with the passage it quotes. The answers themselves stay as the study team left them, each suggestion
 * theirs to confirm or change. With {@code action} {@code stop}, the reading stops, and what it read is taken back.
 * The submission says where the reading stands in {@code aiReadingStatus}, and when it started in
 * {@code aiReadingAt}, which the screen times its progress by.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class AiReadingHandler implements ServiceTaskHandler
{
    private static final String RUN_PREFIX = "aiReading";

    private static final String STATUS_PROPERTY = "aiReadingStatus";

    private static final String QUESTION_KEY = "question";

    @Override
    public String getName()
    {
        return "aiReading";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final Map<String, Resource> answers = DemoStudies.answers(submission);
        clear(answers.values());
        final ModifiableValueMap state = Objects.requireNonNull(submission.adaptTo(ModifiableValueMap.class),
            "The engine can write here");
        if ("stop".equals(Payloads.text(context.getEvent(), "action"))) {
            state.put(STATUS_PROPERTY, "stopped");
            return;
        }
        final Resource protocol = DemoStudies.document(submission, "protocol");
        final Resource version = protocol == null ? null : DemoStudies.latestVersion(protocol);
        if (version == null) {
            throw new InvalidPayloadException("Upload the study protocol first");
        }
        state.put("aiReadingAt", Calendar.getInstance());
        final JsonObject study = DemoStudies.studyOf(protocol);
        if (study == null) {
            state.put(STATUS_PROPERTY, "unknown");
            return;
        }
        read(study, answers, version);
        state.put(STATUS_PROPERTY, "done");
    }

    // What the AI read: where the seed quotes the protocol, with the passage; else the seed's own answer, which the
    // AI read with less certainty and no passage to show
    private static void read(final JsonObject study, final Map<String, Resource> answers, final Resource version)
        throws PersistenceException
    {
        final Set<String> quoted = new HashSet<>();
        int index = 0;
        for (final JsonObject one : study.getJsonArray("extractions").getValuesAs(JsonObject.class)) {
            final Resource answer = answers.get(one.getString(QUESTION_KEY));
            if (answer != null && quoted.add(one.getString(QUESTION_KEY))) {
                final Resource run = run(answer, index++, DemoStudies.asText(one.get("extractedAnswer")),
                    one.getJsonNumber("confidence").doubleValue(), one.getString("reasoning", ""), version);
                quote(run, one, version);
            }
        }
        final JsonObject given = study.getJsonObject("answers");
        for (final Map.Entry<String, JsonValue> entry : given.entrySet()) {
            final Resource answer = answers.get(entry.getKey());
            if (answer != null && !quoted.contains(entry.getKey())) {
                run(answer, index++, DemoStudies.asText(entry.getValue()), 0.7,
                    "The protocol says this, though not in one passage to quote.", version);
            }
        }
    }

    private static Resource run(final Resource answer, final int index, final String read, final double confidence,
        final String reasoning, final Resource version) throws PersistenceException
    {
        final Map<String, Object> fields = new HashMap<>(Map.of(DemoStudies.PRIMARY_TYPE, "sub:Extraction",
            "extractedAnswer", read, "confidence", confidence, "reasoning", reasoning));
        final Resource run = answer.getResourceResolver().create(answer, RUN_PREFIX + index, fields);
        ReferenceUtils.setReferences(run, "sources", List.of(version));
        return run;
    }

    private static void quote(final Resource run, final JsonObject one, final Resource version)
        throws PersistenceException
    {
        final Map<String, Object> fields = new HashMap<>(Map.of(DemoStudies.PRIMARY_TYPE, "sub:Context",
            "quote", one.getString("quote", "")));
        if (one.containsKey("page")) {
            fields.put("page", one.getJsonNumber("page").longValue());
        }
        final Resource context = run.getResourceResolver().create(run, "context", fields);
        DemoStudies.weaklyReference(context, "source", List.of(version));
    }

    // What an earlier mock reading wrote, taken back before reading again or on stopping
    private static void clear(final Iterable<Resource> answers) throws PersistenceException
    {
        final List<Resource> runs = new ArrayList<>();
        for (final Resource answer : answers) {
            for (final Resource child : answer.getChildren()) {
                if (child.getName().startsWith(RUN_PREFIX)) {
                    runs.add(child);
                }
            }
        }
        for (final Resource run : runs) {
            final ResourceResolver resolver = run.getResourceResolver();
            resolver.delete(run);
        }
    }
}
