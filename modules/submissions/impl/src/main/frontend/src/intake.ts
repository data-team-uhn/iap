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

import {
  type DocumentRequirement,
  type FormItem,
  type FormQuestion,
  type FormRequirement,
  type Requirement,
  type SubmissionForm,
  describeBlock,
  isDocumentRequirement,
  isFormRequirement,
  isQuestion,
  isRequired,
} from "./submissionForm";

import type { ReadingPhase } from "./readingProgress";

// The steps of a request whose documents a model reads: upload them, confirm what the model decided
// about them, then complete the rest, which by then is read from them.
export const UPLOAD_STEP = 0;
export const CONFIRM_STEP = 1;
export const COMPLETE_STEP = 2;

// Which step shows a requirement
export function getStep(requirement: Requirement): number {
  if (isDocumentRequirement(requirement)) {
    return UPLOAD_STEP;
  }
  return isFormRequirement(requirement) && requirement.confirmsCategory === true ? CONFIRM_STEP : COMPLETE_STEP;
}

function hasCategory(form: SubmissionForm): boolean {
  return form.requirements.some(requirement => getStep(requirement) === CONFIRM_STEP);
}

// What a step that shows nothing is about: the middle step of a request with no category to confirm,
// which it still passes while the model checks the documents, once they were checked. Undefined for a
// step whose requirements say it themselves, and while reading or once the check went wrong, which the
// reason not to go on says.
export function describeStep(form: SubmissionForm, step: number, reading: boolean): string | undefined {
  if (step !== CONFIRM_STEP || hasCategory(form) || reading || form.extraction?.status !== "done"
    || describeBlock(form.extraction) !== undefined) {
    return undefined;
  }
  // Back from the last step, the answers were read already
  return getStartingStep(form) === COMPLETE_STEP
    ? "The documents were checked, and the answers read from them are filled in. Click Next to see them."
    : "The documents were checked. Click Next to fill in the answers read from them.";
}

// The required documents nothing was uploaded for yet
export function getMissingDocuments(form: SubmissionForm): DocumentRequirement[] {
  return form.requirements.filter(isDocumentRequirement)
    .filter(document => document.required && document.attached.length === 0);
}

// Every question among the items given, those in their sections included
export function getQuestions(items: FormItem[]): FormQuestion[] {
  return items.flatMap(item => isQuestion(item) ? [ item ] : getQuestions(item.items));
}

// Whether a reading already suggested an answer in this form
export function hasReadAnswers(form: FormRequirement): boolean {
  return getQuestions(form.items).some(question => question.provenance !== undefined);
}

// Whether the submitter answered the category the model suggested, in each form that holds one
export function isCategoryConfirmed(form: SubmissionForm): boolean {
  return form.requirements.filter(isFormRequirement)
    .filter(requirement => requirement.confirmsCategory === true)
    .flatMap(requirement => getQuestions(requirement.items))
    .every(question => !isRequired(question) || question.value.length > 0);
}

// Whether the uploads were sent to be read, so a new one would not be read: the intake reads each
// document once. A failed parse is the exception, since sending it again is how it is fixed.
export function areDocumentsSent(form: SubmissionForm): boolean {
  return form.extraction !== undefined && form.extraction.retryable !== true;
}

// The step to open on: the uploads until they were sent, the rest once a form was read from them,
// and what the model decided in between
export function getStartingStep(form: SubmissionForm): number {
  if (form.extraction === undefined) {
    return UPLOAD_STEP;
  }
  const read = form.requirements.filter(isFormRequirement)
    .filter(requirement => getStep(requirement) === COMPLETE_STEP)
    .some(hasReadAnswers);
  return read ? COMPLETE_STEP : CONFIRM_STEP;
}

const WAIT_FOR: Record<ReadingPhase, string> = {
  parsing: "Wait until the documents have been checked.",
  digesting: "Wait until the documents have been checked.",
  extraction: "Wait until the answers have been extracted and their citations checked.",
};

// What stops the submitter from going on, or undefined when nothing does. On the last step, which has no
// next one, only a reading does. `phase` is where the progress bar shows that reading; until it does, the
// step tells what is being read.
export function describeWhyNotNext(form: SubmissionForm, step: number, reading: boolean,
  phase: ReadingPhase = step === COMPLETE_STEP ? "extraction" : "digesting"): string | undefined {
  if (step === UPLOAD_STEP) {
    const missing = getMissingDocuments(form);
    return missing.length > 0
      ? missing.map(document => `Please upload the ${document.label || document.name}.`).join(" ")
      : undefined;
  }
  if (reading) {
    return WAIT_FOR[phase];
  }
  if (step === COMPLETE_STEP) {
    return undefined;
  }
  const block = describeBlock(form.extraction);
  if (block !== undefined) {
    return block;
  }
  if (form.extraction?.status !== "done") {
    return "The documents have to be checked first.";
  }
  return isCategoryConfirmed(form) ? undefined : "Confirm the category to continue.";
}
