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

import { getQuestions } from "../intake";
import { type ProvenanceStatus, getStatus, isPrefilled, parsePdfSource } from "../provenance";
import {
  type AttachedDocument,
  type FormItem,
  type FormQuestion,
  type FormRequirement,
  type Requirement,
  type SubmissionForm,
  isApprovalRequirement,
  isDocumentRequirement,
  isFormRequirement,
  isQuestion,
  isRequired,
  toTitle,
} from "../submissionForm";

// The parts a submission is filled in by, one at a time: each document, and each section of a form.

export interface Part {
  // Names the part in the page's address: the requirement's name, then the section's for a part of a form
  name: string;
  label: string;
  description?: string;
  // What the part asks for. For a section, the form it is in, holding only that section's questions, so that
  // the component drawing forms draws it too.
  requirement: Requirement;
  // The label of the form a section is in
  form?: string;
}

function narrowForm(form: FormRequirement, items: FormItem[]): FormRequirement {
  return { ...form, items };
}

function getFormParts(form: FormRequirement): Part[] {
  const label = toTitle(form.label || form.name);
  // Questions in no section come first, under the form's own name
  const loose = form.items.filter(isQuestion);
  const whole: Part[] = loose.length > 0
    ? [ { name: form.name, label, description: form.description, requirement: narrowForm(form, loose) } ]
    : [];
  const sections = form.items.flatMap(item => isQuestion(item) ? [] : [ {
    name: `${form.name}/${item.name}`,
    label: item.label || item.name,
    description: item.description,
    requirement: narrowForm(form, item.items),
    form: label,
  } ]);
  return [ ...whole, ...sections ];
}

// The parts of a submission, in the schema's order. Approvals are left out: others give them.
export function getParts(form: SubmissionForm): Part[] {
  return form.requirements
    .filter(requirement => !isApprovalRequirement(requirement))
    .flatMap(requirement => isFormRequirement(requirement) ? getFormParts(requirement) : [ {
      name: requirement.name,
      label: toTitle(requirement.label || requirement.name),
      description: requirement.description,
      requirement,
    } ]);
}

export function getPartQuestions(part: Part): FormQuestion[] {
  return isFormRequirement(part.requirement) ? getQuestions(part.requirement.items) : [];
}

// Whether the question still shows a suggestion the submitter has neither confirmed nor changed
export function isUnconfirmed(question: FormQuestion): boolean {
  return isPrefilled(question.provenance, question.value);
}

// The required questions with neither an answer nor a suggestion
export function getUnanswered(part: Part): FormQuestion[] {
  return getPartQuestions(part)
    .filter(question => isRequired(question) && question.value.length === 0 && !isUnconfirmed(question));
}

export function getUnconfirmed(part: Part): FormQuestion[] {
  return getPartQuestions(part).filter(isUnconfirmed);
}

// Whether a required document has nothing attached
export function isMissingDocument({ requirement }: Part): boolean {
  return isDocumentRequirement(requirement) && requirement.required && requirement.attached.length === 0;
}

// Whether the part still needs something only the submitter can give
export function isIncomplete(part: Part): boolean {
  return isMissingDocument(part) || getUnanswered(part).length > 0;
}

// The part to open on: while the submission can be changed, the first with something left to do
export function getStartingPart(parts: Part[], editable: boolean): Part | undefined {
  const left = editable
    ? parts.find(part => isIncomplete(part) || getUnconfirmed(part).length > 0)
    : undefined;
  return left ?? parts.at(0);
}

// Where the saved answer stands against what was read, or undefined when nothing was read for it
export function getSavedStatus(question: FormQuestion): ProvenanceStatus | undefined {
  const { provenance, value } = question;
  return provenance && getStatus(provenance, isUnconfirmed(question) ? provenance.offered : value, value);
}

function getFolder(path: string): string {
  return path.slice(0, path.lastIndexOf("/"));
}

// The PDF to show for an attached document, or undefined when there is none. A Word file is converted as it is
// read, so its PDF is known only from the passages quoted from it, which is stored beside the file.
export function getPdfPath(document: AttachedDocument, form: SubmissionForm): string | undefined {
  const { path } = document;
  if (path === undefined) {
    return undefined;
  }
  if (/\.pdf$/i.test(document.title)) {
    return path;
  }
  return form.requirements.filter(isFormRequirement)
    .flatMap(requirement => getQuestions(requirement.items))
    .flatMap(question => question.provenance?.passages ?? [])
    .flatMap(passage => passage.source === undefined ? [] : [ parsePdfSource(passage.source).url ])
    .find(url => getFolder(url) === getFolder(path));
}
