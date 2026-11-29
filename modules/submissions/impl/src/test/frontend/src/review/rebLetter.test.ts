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

import { decisionLetter, draftLetter, letterText, remarksOf } from "@iap/submissions/review/rebLetter";

const input = { title: "A study", identifier: "IA-00001", pi: "Dr. Kim", about: () => "", issues: [], risks: [],
  reviewer: "Sam Okafor", group: "research ethics" };

describe("the reviewer's own paragraphs in a letter", () => {
  it("are cut where a blank line is, with nothing for nothing", () => {
    expect(remarksOf("First.\n\n  Second,\nstill second.  \n\n\n")).toEqual([ "First.", "Second,\nstill second." ]);
    expect(remarksOf("  ")).toEqual([]);
    expect(remarksOf()).toEqual([]);
  });

  it("come after the points and before the closing, in the REB's letter and in the plain one", () => {
    for (const template of [ "uhnReb", undefined ]) {
      const letter = draftLetter({ ...input, template, remarks: "Please also send the updated budget." });
      expect(letter.remarks).toEqual([ "Please also send the updated budget." ]);
      const text = letterText(letter);
      expect(text.indexOf("Please also send the updated budget.")).toBeLessThan(text.indexOf("Sincerely,"));
    }
  });
});

describe("the REB's decision letter", () => {
  const documents = [ { uuid: "v2", label: "Study protocol", file: "protocol.pdf", version: 2,
    date: "2026-11-22T10:00:00Z" } ];

  it("approves each document in the version reviewed, and says until when", () => {
    const letter = decisionLetter({ ...input, documents });
    const approved = letter.lists?.find(list => list.heading === "Documents approved");
    expect(approved?.items).toEqual([ "Study protocol, version 2 of 22 November 2026 (protocol.pdf)" ]);
    expect(letter.lists?.find(list => list.heading === "Approval")?.items.some(item => item.startsWith("Valid until")))
      .toBe(true);
    expect(letterText(letter)).toContain("- Study protocol, version 2 of 22 November 2026 (protocol.pdf)");
  });

  it("lasts as long as the reviewer set for the submission", () => {
    const letter = decisionLetter({ ...input, documents, validUntil: "2027-06-30" });
    expect(letter.lists?.find(list => list.heading === "Approval")?.items).toContain("Valid until 30 June 2027");
  });

  it("puts the suggestions apart, as no conditions of approval", () => {
    const suggestion = { id: "s", kind: "issue" as const, text: "Consider a sensitivity analysis.", author: "me",
      created: "", mine: true, subjects: [], replies: [], nature: "suggestion" as const };
    const letter = decisionLetter({ ...input, issues: [ suggestion ], documents });
    expect(letter.sections).toHaveLength(1);
    expect(letter.sections[0].heading).toBe("Suggestions, not conditions of approval");
    expect(letter.sections[0].points[0]).toMatchObject({ label: "Suggestion", text: "Consider a sensitivity analysis." });
    expect(decisionLetter({ ...input, documents }).sections).toEqual([]);
  });
});
