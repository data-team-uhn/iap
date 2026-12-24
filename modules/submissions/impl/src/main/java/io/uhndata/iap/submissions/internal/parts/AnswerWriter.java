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

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.utils.ReferenceUtils;

/**
 * Creates the answers of a submission. An answer is a child of its submission, named by a UUID, and references the
 * question it answers. The caller makes the submission writable first.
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
     * @param submission the submission, read through the session that is writing it, and checked out
     * @param question the question
     * @return the answer, not yet committed
     * @throws PersistenceException when it cannot be written
     */
    public Resource createEmpty(final Resource submission, final Question question) throws PersistenceException
    {
        return create(submission, question, Map.of("jcr:primaryType", ANSWER_TYPE));
    }

    /**
     * Creates the answer to a question, holding values.
     *
     * @param submission the submission, read through the session that is writing it, and checked out
     * @param question the question
     * @param values the values
     * @return the answer, not yet committed
     * @throws PersistenceException when it cannot be written
     */
    public Resource create(final Resource submission, final Question question, final String[] values)
        throws PersistenceException
    {
        return create(submission, question, Map.of("jcr:primaryType", ANSWER_TYPE, VALUE_PROPERTY, values));
    }

    private static Resource create(final Resource submission, final Question question,
        final Map<String, Object> properties) throws PersistenceException
    {
        final ResourceResolver resolver = submission.getResourceResolver();
        final Resource answer = resolver.create(submission, UUID.randomUUID().toString(), properties);
        ReferenceUtils.setReference(answer, QUESTION_PROPERTY, Objects.requireNonNull(
            resolver.getResource(question.getPath()), "A question is readable wherever it is answered"));
        return answer;
    }
}
