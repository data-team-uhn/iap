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
import java.util.List;
import java.util.Map;
import java.util.Objects;

import jakarta.json.JsonObject;
import jakarta.json.JsonString;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * PRETOTYPE. The demo's mock of the AI checking a new submission just before it is sent: its pre-review, as the seed
 * has it for the demo study the protocol is of, written as the screening a real pre-review writes, each finding about
 * the answers or documents it names, with what it saw of each in {@code seen}. Checked again, a finding the study
 * team has not answered, whose answers or documents changed since, is no longer found; the others stay, with what
 * the team said of them. The screening says when it last checked in {@code checkedAt}.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class AiCheckHandler implements ServiceTaskHandler
{
    private static final String SCREENING_NODE = "screening";

    private static final String CHECKED_AT = "checkedAt";

    private static final String SUMMARY_PROPERTY = "summary";

    private static final String SEEN_PROPERTY = "seen";

    @Override
    public String getName()
    {
        return "aiCheck";
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource submission = ExecutionHost.of(context);
        final Resource existing = submission.getChild(SCREENING_NODE);
        if (existing != null) {
            again(existing);
            return;
        }
        final Resource protocol = DemoStudies.document(submission, "protocol");
        final JsonObject study = protocol == null ? null : DemoStudies.studyOf(protocol);
        final Map<String, Object> fields = new HashMap<>(Map.of(DemoStudies.PRIMARY_TYPE, "sub:Screening",
            CHECKED_AT, Calendar.getInstance()));
        final JsonObject screening = study == null ? null : study.getJsonObject("screening");
        fields.put(SUMMARY_PROPERTY, screening == null ? "The AI found nothing to point out."
            : screening.getString(SUMMARY_PROPERTY, ""));
        final Resource written = submission.getResourceResolver().create(submission, SCREENING_NODE, fields);
        if (screening != null) {
            check(submission, written, screening, DemoStudies.latestVersion(protocol));
        }
    }

    private static void check(final Resource submission, final Resource written, final JsonObject screening,
        final Resource version) throws PersistenceException
    {
        final ResourceResolver resolver = submission.getResourceResolver();
        final String schema = DemoStudies.pathOf(submission, "schemaVersion");
        final Map<String, Resource> answers = DemoStudies.answers(submission);
        for (final JsonObject assessment : screening.getJsonArray("assessments").getValuesAs(JsonObject.class)) {
            final String name = assessment.getString("approval") + "/" + assessment.getString("topic");
            final Resource topic = resolver.getResource(schema + "/" + name);
            if (topic == null) {
                continue;
            }
            final Resource here = resolver.create(written, name.replace('/', '-'), Map.of(DemoStudies.PRIMARY_TYPE,
                "sub:Assessment", SUMMARY_PROPERTY, assessment.getString(SUMMARY_PROPERTY, "")));
            ReferenceUtils.setReference(here, "topic", topic);
            int index = 0;
            for (final JsonObject comment : assessment.getJsonArray("comments").getValuesAs(JsonObject.class)) {
                finding(submission, here, "comment" + index++, comment, answers, version);
            }
        }
    }

    private static void finding(final Resource submission, final Resource assessment, final String name,
        final JsonObject comment, final Map<String, Resource> answers, final Resource version)
        throws PersistenceException
    {
        final Map<String, Object> fields = new HashMap<>(Map.of(DemoStudies.PRIMARY_TYPE, "sub:Comment",
            "text", comment.getString("text", ""), "author", DemoStudies.AI_AUTHOR,
            "kind", comment.getString("kind", ""), "tags", new String[] { comment.getString("severity", "medium") }));
        if (comment.containsKey("suggestion")) {
            fields.put("suggestion", comment.getString("suggestion"));
        }
        final List<Resource> subjects = subjectsOf(submission, comment, answers);
        fields.put(SEEN_PROPERTY, subjects.stream().map(DemoStudies::print).toArray(String[]::new));
        final Resource written = submission.getResourceResolver().create(assessment, name, fields);
        if (!subjects.isEmpty()) {
            DemoStudies.weaklyReference(written, "subjects", subjects);
        }
        passage(written, comment, version);
    }

    // What a finding is about: the answers to the questions it names, or the documents it names
    private static List<Resource> subjectsOf(final Resource submission, final JsonObject comment,
        final Map<String, Resource> answers)
    {
        final List<Resource> subjects = new ArrayList<>();
        if (!comment.containsKey("subjects")) {
            return subjects;
        }
        for (final JsonString subject : comment.getJsonArray("subjects").getValuesAs(JsonString.class)) {
            final Resource answer = answers.get(subject.getString());
            final Resource found = answer != null ? answer : DemoStudies.document(submission, subject.getString());
            if (found != null) {
                subjects.add(found);
            }
        }
        return subjects;
    }

    // The passage of the protocol a finding quotes, if it quotes one
    private static void passage(final Resource written, final JsonObject comment, final Resource version)
        throws PersistenceException
    {
        if (comment.containsKey("quote") && version != null) {
            final Map<String, Object> passage = new HashMap<>(Map.of(DemoStudies.PRIMARY_TYPE, "sub:Context",
                "quote", comment.getString("quote")));
            if (comment.containsKey("page")) {
                passage.put("page", comment.getJsonNumber("page").longValue());
            }
            final Resource quote = written.getResourceResolver().create(written, "context", passage);
            DemoStudies.weaklyReference(quote, "source", List.of(version));
        }
    }

    // Checked again: a finding the team left unanswered, about something changed since, is no longer found
    private static void again(final Resource screening) throws PersistenceException
    {
        final ModifiableValueMap state = Objects.requireNonNull(screening.adaptTo(ModifiableValueMap.class),
            "The engine can write here");
        final List<Resource> gone = new ArrayList<>();
        for (final Resource assessment : screening.getChildren()) {
            for (final Resource comment : assessment.getChildren()) {
                if (comment.getChild("response") == null && changed(comment)) {
                    gone.add(comment);
                }
            }
        }
        for (final Resource comment : gone) {
            comment.getResourceResolver().delete(comment);
        }
        state.put(CHECKED_AT, Calendar.getInstance());
    }

    // Whether the team changed an answer or a document the finding is about since the AI saw it
    private static boolean changed(final Resource comment)
    {
        final String[] subjects = comment.getValueMap().get("subjects", new String[0]);
        final String[] seen = comment.getValueMap().get(SEEN_PROPERTY, new String[0]);
        for (int i = 0; i < subjects.length && i < seen.length; i++) {
            final Resource node = DemoStudies.byIdentifier(comment, subjects[i]);
            if (node != null && !DemoStudies.print(node).equals(seen[i])) {
                return true;
            }
        }
        return false;
    }
}
