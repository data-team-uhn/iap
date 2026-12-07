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

import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.models.Answer;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.ExecutionHost;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * The service task that copies onto a submission the answers that name it. A question's {@code submissionProperty}
 * is the property of the submission its answer becomes, such as {@code title}, so that what a submission is called in
 * lists and headers follows what its author answered, rather than being asked for separately.
 *
 * <p>The answer's values, as stored, are joined by semicolons. An answer the save clears clears the property; an
 * answer merely empty, as one the save only created, leaves it, so that a submission named before it had such an
 * answer keeps its name. A question may not name a property the platform itself keeps on a submission, such as its
 * schema version or its tags, nor one in a namespace: such a question is skipped, and said so in the log.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class CopyToSubmissionHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "copyToSubmission";

    /** The question property naming the submission property its answer becomes. */
    public static final String SUBMISSION_PROPERTY = "submissionProperty";

    private static final Logger LOGGER = LoggerFactory.getLogger(CopyToSubmissionHandler.class);

    /** What the platform keeps on a submission, which no answer may overwrite. */
    private static final Set<String> KEPT_PROPERTIES = Set.of("schemaVersion", "schema", "tags", "aggregatedTags",
        "identifier", "createdBy", "submittedAt");

    /** A plain property name, outside any namespace. */
    private static final Pattern PLAIN_NAME = Pattern.compile("[a-z][A-Za-z0-9]*");

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource target = SubmissionHost.require(ExecutionHost.of(context), HANDLER_NAME);
        final Submission submission = SubmissionHost.read(target, HANDLER_NAME);
        final ModifiableValueMap properties = Objects.requireNonNull(target.adaptTo(ModifiableValueMap.class),
            "The engine writes through a session that can modify what it was given");
        final Set<String> saved = context.getEvent().getPayload().keySet();
        for (final Answer answer : submission.getAnswers()) {
            final Question question = answer.getQuestion();
            final String property = namedBy(target, question);
            if (property == null) {
                continue;
            }
            final String[] values = answer.getValue();
            if (values != null && values.length > 0) {
                properties.put(property, String.join("; ", values));
            } else if (savedNow(question, saved)) {
                properties.remove(property);
            }
        }
    }

    /**
     * Whether this save gave the question its answer, by the question paths it was sent, relative to the schema
     * version.
     *
     * @param question a question answered
     * @param saved the question paths this save was sent
     * @return {@code true} if the save answered the question
     */
    private static boolean savedNow(final Question question, final Set<String> saved)
    {
        return saved.stream().anyMatch(path -> question.getPath().endsWith("/" + path));
    }

    /**
     * The submission property an answer to a question becomes, if the question names one it may.
     *
     * @param near any resource of the session, to read the question with
     * @param question the question answered, or {@code null} when the answer's question is gone
     * @return the property, or {@code null} when the question names none, or one it may not
     */
    private static String namedBy(final Resource near, final Question question)
    {
        final Resource asked = question == null ? null : near.getResourceResolver().getResource(question.getPath());
        final String property = asked == null ? null : asked.getValueMap().get(SUBMISSION_PROPERTY, String.class);
        if (property == null) {
            return null;
        }
        if (KEPT_PROPERTIES.contains(property) || !PLAIN_NAME.matcher(property).matches()) {
            LOGGER.warn("{} may not name the submission's {}, so its answer is not copied", question.getPath(),
                property);
            return null;
        }
        return property;
    }
}
