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

import { wordingOf, type ReviewNote } from "@iap/submissions/review/reviewData";

const issue = (more: Partial<ReviewNote> = {}): ReviewNote => ({ id: "/s/review/issue", kind: "issue",
  text: "The author's words.", author: "reb-reviewer", created: "2026-12-01T10:00:00Z", mine: false, subjects: [],
  replies: [], ...more });
const reply = (text: string, created: string, reword = true) => ({ path: `/s/review/issue/${created}`, text,
  author: "reb-reviewer-2", created, replies: [], ...reword ? { reword } : {} });

describe("wordingOf", () => {
  it("goes into the letter in its author's words, unless a colleague suggested others", () => {
    expect(wordingOf(issue())).toEqual({ text: "The author's words." });
    expect(wordingOf(issue({ replies: [ reply("Just a comment.", "2026-12-02T10:00:00Z", false) ] })))
      .toEqual({ text: "The author's words." });
  });

  it("takes the latest wording suggested", () => {
    const replies = [ reply("First.", "2026-12-02T10:00:00Z"), reply("Second.", "2026-12-03T10:00:00Z") ];
    expect(wordingOf(issue({ replies }))).toEqual({ text: "Second.", reword: replies[1].path });
  });

  it("goes back to its author's words once they change them after a suggestion", () => {
    const replies = [ reply("Suggested.", "2026-12-02T10:00:00Z") ];
    expect(wordingOf(issue({ replies, text: "Changed since.", editedAt: "2026-12-03T10:00:00Z" })))
      .toEqual({ text: "Changed since." });
  });
});
