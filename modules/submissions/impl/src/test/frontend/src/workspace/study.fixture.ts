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
  APPROVAL_REQUIREMENT_TYPE,
  type ApprovalRequirement,
  DOCUMENT_REQUIREMENT_TYPE,
  type DocumentRequirement,
  FORM_REQUIREMENT_TYPE,
  type FormItem,
  type FormQuestion,
  type FormRequirement,
  QUESTION,
  SECTION,
  type SubmissionForm,
} from "@iap/submissions/submissionForm";

// A study's submission: a protocol the AI reads, and a form of two sections filled in from it

export const PATH = "/Submissions/demo-1";
export const PROTOCOL_PDF = `${PATH}/protocol/v1/file/uploadedFile`;

export function aQuestion(path: string, text: string, overrides: Partial<FormQuestion> = {}): FormQuestion {
  return {
    name: path.slice(path.lastIndexOf("/") + 1), type: QUESTION, path, text, dataType: "text", minAnswers: 1,
    maxAnswers: 1, options: [], value: [], ...overrides,
  };
}

// The same question with an answer the AI suggests, quoted from page 2 of the protocol
export function withSuggestion(question: FormQuestion, suggested: string, quote: string): FormQuestion {
  return {
    ...question,
    provenance: {
      suggested: [ suggested ], offered: question.value.length > 0 ? [] : [ suggested ], confidence: 0.9,
      reasoning: `Because of ${suggested}.`,
      passages: [ { quote, cite: "p. 2", source: `${PROTOCOL_PDF}#page=2` } ],
      evidenceRejected: false, actedOn: false,
    },
  };
}

export function aSection(name: string, label: string, items: FormItem[]): FormItem {
  return { name, type: SECTION, label, items };
}

export function aForm(items: FormItem[], overrides: Partial<FormRequirement> = {}): FormRequirement {
  return {
    name: "study", path: "/Schemas/study/v1/study", type: FORM_REQUIREMENT_TYPE, label: "front door", items, ...overrides,
  };
}

export function aProtocol(attached = [ { title: "protocol.pdf", path: PROTOCOL_PDF } ]): DocumentRequirement {
  return {
    name: "protocol", path: "/Schemas/study/v1/protocol", type: DOCUMENT_REQUIREMENT_TYPE, label: "study protocol",
    required: true, acceptedFileTypes: [], attached,
  };
}

export const AN_APPROVAL: ApprovalRequirement = {
  name: "ethics", path: "/Schemas/study/v1/ethics", type: APPROVAL_REQUIREMENT_TYPE, label: "ethics approval",
  approverGroup: "ethics-board",
};

export function aSubmission(overrides: Partial<SubmissionForm> = {}): SubmissionForm {
  return {
    path: PATH, title: "METRO", editable: true, readsDocuments: true,
    requirements: [
      aProtocol(),
      aForm([
        aSection("scope", "Scope", [ aQuestion("study/scope/title", "What is the title?") ]),
        aSection("sites", "Sites", [ aQuestion("study/sites/lead", "Who leads it?") ]),
      ]),
      AN_APPROVAL,
    ],
    ...overrides,
  };
}
