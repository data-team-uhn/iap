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

import { describe, expect, it } from "vitest";

import {
  APPROVAL_REQUIREMENT_TYPE,
  DOCUMENT_REQUIREMENT_TYPE,
  FORM_REQUIREMENT_TYPE,
  QUESTION,
  type FormQuestion,
  type Requirement,
  type SubmissionForm,
} from "@iap/submissions/submissionForm";
import { changedCounts, firstPart, isIncomplete, partsOf } from "@iap/submissions/teamModel";

const question = (name: string, value: string[], minAnswers = 1): FormQuestion => ({ name, type: QUESTION,
  path: `about/${name}`, text: name, dataType: "text", minAnswers, maxAnswers: 1, options: [], value });

const about = (items: FormQuestion[]): Requirement => ({ name: "about", path: "/S/v1/about",
  type: FORM_REQUIREMENT_TYPE, label: "About", items } as Requirement);
const protocol = (attached: { title: string }[]): Requirement => ({ name: "protocol", path: "/S/v1/protocol",
  type: DOCUMENT_REQUIREMENT_TYPE, label: "Protocol", required: true, acceptedFileTypes: [], attached } as Requirement);
const approval = { name: "reb", path: "/S/v1/reb", type: APPROVAL_REQUIREMENT_TYPE, label: "REB",
  approverGroup: "reb" } as Requirement;

const formOf = (requirements: Requirement[]) => ({ requirements } as unknown as SubmissionForm);

describe("teamModel", () => {
  it("lists the forms and documents, not the approvals", () => {
    expect(partsOf(formOf([ about([]), approval, protocol([]) ])).map(part => part.name)).toEqual([ "about", "protocol" ]);
  });

  it("finds a part incomplete while a required question or document is missing", () => {
    expect(isIncomplete(about([ question("pi", []) ]))).toBe(true);
    expect(isIncomplete(about([ question("pi", [ "Dr. X" ]), question("note", [], 0) ]))).toBe(false);
    expect(isIncomplete(protocol([]))).toBe(true);
    expect(isIncomplete(protocol([ { title: "p.pdf" } ]))).toBe(false);
  });

  it("counts the answers each form changed since the copy", () => {
    const form = formOf([ about([ question("pi", []), question("title", []) ]), protocol([]) ]);
    const now = new Map([ [ "about/pi", [ "Dr. Y" ] ], [ "about/title", [ "T" ] ] ]);
    const before = new Map([ [ "about/pi", [ "Dr. X" ] ], [ "about/title", [ "T" ] ] ]);

    expect([ ...changedCounts(form, now, before) ]).toEqual([ [ "about", 1 ] ]);
  });

  it("opens the part asked for, else the first incomplete one while editable, else the first", () => {
    const parts = [ about([ question("pi", [ "Dr. X" ]) ]), protocol([]) ];

    expect(firstPart(parts, true, "about")).toBe("about");
    expect(firstPart(parts, true)).toBe("protocol");
    expect(firstPart(parts, false)).toBe("about");
  });
});
