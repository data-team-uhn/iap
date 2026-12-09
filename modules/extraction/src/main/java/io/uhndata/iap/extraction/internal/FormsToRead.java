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
package io.uhndata.iap.extraction.internal;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import org.osgi.service.component.annotations.Component;

import io.uhndata.iap.schemas.models.ClassificationRequirement;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.FormRequirement;
import io.uhndata.iap.schemas.models.Question;
import io.uhndata.iap.submissions.models.File;
import io.uhndata.iap.submissions.models.Submission;

/**
 * The forms the main extraction reads, in schema order, each with the documents it names and the questions still
 * open. A form is read only when it applies and names its documents. A question is open while nobody answered it
 * and the model was never asked it, or was not asked it of a newer version of a document it reads. A category
 * question is left to the categorisation.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = FormsToRead.class)
public class FormsToRead
{
    /**
     * One form to read.
     *
     * @param form the form requirement
     * @param files the parsed uploads it names, in the order named
     * @param labels the label of each upload's document requirement, in the same order
     * @param questions its open questions, keyed by {@link ExtractionField#getKey}, in schema order
     * @version $Id$
     * @since 0.1.0
     */
    record FormToRead(FormRequirement form, List<File> files, List<String> labels, Map<String, Question> questions)
    {
    }

    /**
     * The forms that have open questions and at least one parsed upload to read them from.
     *
     * @param submission the submission
     * @return the forms to read, in schema order; empty when there is nothing to read
     */
    List<FormToRead> getFormsToRead(final Submission submission)
    {
        return getFormsToRead(submission, readAnswers(submission));
    }

    /**
     * What Next and Read again need, with the answers read once for both: why a form cannot be read now, or else
     * the forms to read.
     *
     * @param submission the submission
     * @return the reason not to start, or {@code null} with the forms to read
     */
    ReadingPlan planReading(final Submission submission)
    {
        final Answers answers = readAnswers(submission);
        final String reason = findReasonNotToStart(submission, answers);
        return new ReadingPlan(reason, reason == null ? getFormsToRead(submission, answers) : List.of());
    }

    /**
     * Why the forms cannot be read now, or the forms to read.
     *
     * @param reasonNotToStart the message for the submitter, or {@code null} when the forms can be read
     * @param forms the forms to read, empty when there is a reason not to start
     * @version $Id$
     * @since 0.1.0
     */
    record ReadingPlan(String reasonNotToStart, List<FormToRead> forms)
    {
    }

    /**
     * The answers the open questions are worked out from, read once per request.
     *
     * @param categories the paths of the questions the classifications fill
     * @param answeredOrRead the paths of the questions answered or read already
     * @version $Id$
     * @since 0.1.0
     */
    private record Answers(Set<String> categories, Set<String> answeredOrRead)
    {
    }

    private Answers readAnswers(final Submission submission)
    {
        return new Answers(getCategoryQuestions(submission), ExtractionFields.getAnsweredOrRead(submission));
    }

    private List<FormToRead> getFormsToRead(final Submission submission, final Answers answers)
    {
        return getReadableForms(submission).stream()
            .map(form -> {
                final Map<String, File> parsed = getParsedFiles(submission, form);
                final List<File> files = List.copyOf(parsed.values());
                final List<String> labels = parsed.keySet().stream()
                    .map(name -> SubmissionFiles.findDocumentRequirement(submission, name))
                    .map(DocumentRequirement::getLabel)
                    .toList();
                return new FormToRead(form, files, labels, getOpenQuestions(submission, form, files, answers));
            })
            .filter(reading -> !reading.files().isEmpty() && !reading.questions().isEmpty())
            .toList();
    }

    /**
     * Why the reading cannot start: a form with open questions names a document that should be there and cannot be
     * read.
     *
     * @param submission the submission
     * @return the message for the submitter, or {@code null} when every document a form needs can be read
     */
    String findReasonNotToStart(final Submission submission)
    {
        return findReasonNotToStart(submission, readAnswers(submission));
    }

    private String findReasonNotToStart(final Submission submission, final Answers answers)
    {
        return getReadableForms(submission).stream()
            .filter(form -> !getOpenQuestions(submission, form, List.of(), answers).isEmpty())
            .flatMap(form -> form.getReadDocumentNames().stream())
            .map(name -> SubmissionFiles.findReasonUnreadable(submission, name))
            .filter(Objects::nonNull)
            .findFirst()
            .orElse(null);
    }

    /** The form's documents that have a parsed upload, by name, in the order the form names them. */
    private Map<String, File> getParsedFiles(final Submission submission, final FormRequirement form)
    {
        final Map<String, File> parsed = new LinkedHashMap<>();
        for (final String name : form.getReadDocumentNames()) {
            final File file = SubmissionFiles.findCurrentFile(submission, name);
            if (isParsed(file)) {
                parsed.put(name, file);
            }
        }
        return parsed;
    }

    private boolean isParsed(final File file)
    {
        return file != null && ParsePropertyNames.STATUS_COMPLETED.equals(file.getParseStatus());
    }

    /** The forms that apply and name the documents they read, in schema order. */
    private List<FormRequirement> getReadableForms(final Submission submission)
    {
        return submission.getSchemaVersion().getFormRequirements().stream()
            .filter(form -> !form.getReadDocumentNames().isEmpty() && submission.isApplicable(form))
            .toList();
    }

    /**
     * The form's questions, with an extraction prompt or without, that nobody answered and the model was never asked,
     * and those not yet read from a newer version of a document the form reads.
     */
    private Map<String, Question> getOpenQuestions(final Submission submission, final FormRequirement form,
        final List<File> files, final Answers answers)
    {
        final Map<String, Question> questions = new LinkedHashMap<>(
            ExtractionFields.getExtractable(submission, form.getName()));
        questions.values().removeIf(question -> answers.categories().contains(question.getPath()));
        final Set<String> unread = ExtractionFields.getUnreadInNewerVersions(submission, questions.values(), files);
        questions.values().removeIf(question -> answers.answeredOrRead().contains(question.getPath())
            && !unread.contains(question.getPath()));
        return questions;
    }

    /** The paths of the questions the schema's classifications fill. */
    private Set<String> getCategoryQuestions(final Submission submission)
    {
        return submission.getSchemaVersion().getRequirements().stream()
            .filter(ClassificationRequirement.class::isInstance)
            .map(requirement -> ((ClassificationRequirement) requirement).getQuestion())
            .filter(Objects::nonNull)
            .map(Question::getPath)
            .collect(Collectors.toSet());
    }
}
