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

// PRETOTYPE. What the study team's page computes about the parts of a submission: which it lists, which still lack
// something the team must give, and how many answers in each changed since a reviewer group sent it back.

import { isChanged } from "./review/reviewData";
import {
  type FormItem,
  type FormQuestion,
  type Requirement,
  type SubmissionForm,
  isApprovalRequirement,
  isDocumentRequirement,
  isFormRequirement,
  isQuestion,
  isRequired,
} from "./submissionForm";

// The parts the team fills in, in the schema's order: forms and documents, not the approvals others grant
export function partsOf(form: SubmissionForm): Requirement[] {
  return form.requirements.filter(requirement => !isApprovalRequirement(requirement));
}

export function questionsIn(items: FormItem[]): FormQuestion[] {
  return items.flatMap(item => (isQuestion(item) ? [ item ] : questionsIn(item.items)));
}

// Whether a part still lacks what it must have: an answer to a required question, or a required document
export function isIncomplete(requirement: Requirement): boolean {
  if (isFormRequirement(requirement)) {
    return questionsIn(requirement.items).some(question => isRequired(question) && question.value.length === 0);
  }
  return isDocumentRequirement(requirement) && requirement.required && requirement.attached.length === 0;
}

// How many answers in each form changed since the copy kept as the study was sent back, by the form's name; forms
// with none are left out
export function changedCounts(form: SubmissionForm, now: Map<string, string[]>, before: Map<string, string[]>)
  : Map<string, number> {
  return new Map(form.requirements.filter(isFormRequirement).flatMap(requirement => {
    const count = questionsIn(requirement.items)
      .filter(question => isChanged(before.get(question.path) ?? [], now.get(question.path) ?? [])).length;
    return count > 0 ? [ [ requirement.name, count ] as const ] : [];
  }));
}

// The part to open first: the one asked for, if there is one; else, while the team can change the study, the first
// still lacking something; else the first
export function firstPart(parts: Requirement[], editable: boolean, asked?: string): string | undefined {
  const named = parts.find(part => part.name === asked);
  return (named ?? (editable ? parts.find(isIncomplete) : undefined) ?? parts.at(0))?.name;
}
