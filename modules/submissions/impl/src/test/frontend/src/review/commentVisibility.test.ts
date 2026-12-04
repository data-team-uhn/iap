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

import { canSee, keepComments, visibilityLabel, visibilityOf } from "@iap/submissions/review/commentVisibility";

const comment = (level: string, more: Record<string, unknown> = {}) => ({ "jcr:primaryType": "sub:Comment",
  author: "reb-reviewer", group: "reb-reviewers", visibility: level, ...more });

describe("canSee", () => {
  it("shows a private comment to its writer alone", () => {
    const note = { author: "reb-reviewer", visibility: visibilityOf(comment("private")) };
    expect(canSee(note, "reb-reviewer", [])).toBe(true);
    expect(canSee(note, "reb-chair", [ "reb-reviewers" ])).toBe(false);
  });

  it("shows a group's comment to its members, and a picked one to the reviewers and groups picked", () => {
    const group = { author: "reb-reviewer", group: "reb-reviewers", visibility: visibilityOf(comment("group")) };
    expect(canSee(group, "reb-chair", [ "reb-chairs", "reb-reviewers" ])).toBe(true);
    expect(canSee(group, "digital-reviewer", [ "digital-reviewers" ])).toBe(false);
    const picked = { author: "reb-reviewer",
      visibility: visibilityOf(comment("people", { audience: [ "reb-chair", "digital-reviewers" ] })) };
    expect(canSee(picked, "reb-chair", [])).toBe(true);
    expect(canSee(picked, "digital-reviewer", [ "digital-reviewers" ])).toBe(true);
    expect(canSee(picked, "rqi-reviewer", [ "rqi-reviewers" ])).toBe(false);
  });

  it("reads a comment that says nothing of its readers as private", () => {
    expect(visibilityOf({ author: "reb-reviewer" })).toEqual({ level: "private", audience: [] });
  });
});

describe("keepComments", () => {
  it("keeps the shared comments a reader may read, or only their own private ones", () => {
    const discussion = { "jcr:primaryType": "sub:Discussion", a: comment("reviewers"), b: comment("private"),
      c: comment("group", { author: "digital-reviewer", group: "digital-reviewers" }) };
    expect(Object.keys(keepComments(discussion, "reb-reviewer", [ "reb-reviewers" ], "shared") ?? {}))
      .toEqual([ "jcr:primaryType", "a" ]);
    expect(Object.keys(keepComments(discussion, "reb-reviewer", [ "reb-reviewers" ], "private") ?? {}))
      .toEqual([ "jcr:primaryType", "b" ]);
  });
});

describe("visibilityLabel", () => {
  it("names who reads a comment by the groups and reviewers it is for", () => {
    const audience = { groups: [ { name: "reb-reviewers", label: "REB" } ],
      people: [ { name: "reb-chair", label: "Dr. Elena Varga" } ] };
    expect(visibilityLabel({ level: "private", audience: [] }, audience)).toBe("Only you");
    expect(visibilityLabel({ level: "group", audience: [] }, audience, "reb-reviewers")).toBe("REB");
    expect(visibilityLabel({ level: "people", audience: [ "reb-chair", "reb-reviewers" ] }, audience))
      .toBe("Dr. Elena Varga, REB");
  });
});
