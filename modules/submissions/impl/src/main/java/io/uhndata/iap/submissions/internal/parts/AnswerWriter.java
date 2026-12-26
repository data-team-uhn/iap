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
package io.uhndata.iap.submissions.internal.parts;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.models.Submission;
import io.uhndata.iap.utils.ReferenceUtils;
import io.uhndata.iap.utils.VersioningUtils;

/**
 * Writes the answers of a submission. An answer is a child of its submission, named by a UUID, and references the
 * question it answers. A checked-in submission is checked out before it is written to. Nothing is committed.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = AnswerWriter.class)
public class AnswerWriter
{
    /** The node type of an answer. */
    private static final String ANSWER_TYPE = "sub:Answer";

    /** The {@code REFERENCE} property naming the question an answer answers. */
    private static final String QUESTION_PROPERTY = "question";

    /** The property holding an answer's values. */
    private static final String VALUE_PROPERTY = "value";

    /**
     * Creates the empty answer to a question, which its author fills in later.
     *
     * @param submission the submission, read through the session that is writing it
     * @param question a question the submission has no answer to
     * @throws PersistenceException when it cannot be written
     */
    public void createEmpty(final Resource submission, final Question question) throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        create(submission, question, Map.of("jcr:primaryType", ANSWER_TYPE));
    }

    /**
     * Stores the answer to a question, in place of the one the submission may already have.
     *
     * @param submission the submission, read through the session that is writing it
     * @param question the question
     * @param values the values as text, whatever the question's {@code dataType}, stored as given and not checked
     *            against the question; empty to clear the answer
     * @throws PersistenceException when it cannot be written
     */
    public void store(final Resource submission, final Question question, final String... values)
        throws PersistenceException
    {
        VersioningUtils.checkOut(submission);
        final Resource existing = findAnswer(submission, question);
        if (existing == null) {
            create(submission, question, Map.of("jcr:primaryType", ANSWER_TYPE, VALUE_PROPERTY, values));
        } else {
            Objects.requireNonNull(existing.adaptTo(ModifiableValueMap.class),
                "The session writing a submission can modify its answers").put(VALUE_PROPERTY, values);
        }
    }

    private static Resource findAnswer(final Resource submission, final Question question)
    {
        return Objects.requireNonNull(submission.adaptTo(Submission.class), "Only a submission has answers")
            .getAnswers().stream()
            .filter(answer -> question.getIdentifier().equals(answer.get(QUESTION_PROPERTY, String.class)))
            .map(answer -> submission.getResourceResolver().getResource(answer.getPath()))
            .findFirst()
            .orElse(null);
    }

    private static void create(final Resource submission, final Question question,
        final Map<String, Object> properties) throws PersistenceException
    {
        final Resource answer =
            submission.getResourceResolver().create(submission, UUID.randomUUID().toString(), properties);
        ReferenceUtils.setReference(answer, QUESTION_PROPERTY, question);
    }
}
