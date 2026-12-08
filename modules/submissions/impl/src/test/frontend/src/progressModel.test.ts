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
  describeIssues,
  progressOf,
  reviewsOf,
  studyOf,
  type ProgressApproval,
  type ProgressIssue,
  type ProgressReview,
  type ProgressStudy,
} from "@iap/submissions/progressModel";

const day = (iso: string) => iso.slice(5, 10);
const options = { day, long: (iso: string) => iso.slice(0, 10) };

const reb: ProgressApproval = { name: "reb", path: "/S/v1/reb", label: "Research ethics", consulting: false,
  lettered: true };
const rqi: ProgressApproval = { name: "rqi", path: "/S/v1/rqi", label: "Research quality", consulting: true,
  lettered: false };
const digital: ProgressApproval = { name: "digital", path: "/S/v1/digital", label: "Digital review",
  consulting: false, lettered: false };

const study = (more: Partial<ProgressStudy> = {}): ProgressStudy =>
  ({ approvedAt: {}, approvedUntil: {}, clocks: {}, ...more });

const review = (requirement: string, more: Partial<ProgressReview> = {}): ProgressReview =>
  ({ requirement, tags: [ "in-progress" ], openedAt: "2026-11-17T10:00:00Z", letters: [], issues: [], ...more });

const point = (at: string, nature?: "required-change" | "question", more: Partial<ProgressIssue> = {}): ProgressIssue =>
  ({ id: `/r/${at}`, text: "A point", at, subjects: [], ...nature ? { nature } : {}, ...more });

const sentBack = (at: string) => ({ outcome: "changes-requested", at, text: "Please change these." });

describe("progressOf", () => {
  it("has a group not started until one of its reviewers opens a review, and in review once one does", () => {
    const { rows } = progressOf([ reb, digital ], [ review(digital.path) ], study(), options);

    expect(rows.map(row => [ row.stage, row.detail ])).toEqual([
      [ "not-started", undefined ],
      [ "in-review", "Since 11-17" ],
    ]);
  });

  it("says the study is back with its team, with what the group asked for in the round it sent back", () => {
    const issues = [
      point("2026-11-10T10:00:00Z", "required-change"),
      point("2026-11-19T09:00:00Z"),
      point("2026-11-19T09:00:00Z", "question"),
      point("2026-11-19T09:30:00Z", "required-change"),
      point("2026-11-25T09:00:00Z", "question"),
    ];
    const letters = [ sentBack("2026-11-11T10:00:00Z"), sentBack("2026-11-19T10:00:00Z") ];
    const { rows } = progressOf([ reb ], [ review(reb.path, { tags: [ "changes-requested" ], letters, issues }) ],
      study({ resubmittedAt: "2026-11-15T10:00:00Z" }), options);

    expect(rows[0]).toMatchObject({ stage: "back", detail: "Sent back 11-19 · 2 required changes and 1 question",
      letter: { action: "Read the letter", text: "Please change these." } });
  });

  it("lists the round's points, and counts those the team has said nothing about yet", () => {
    const issues = [
      point("2026-11-18T10:00:00Z", "required-change", { answer: "Done, see section 3." }),
      point("2026-11-18T10:00:00Z", "question", { status: "sponsor-pending" }),
      point("2026-11-18T10:00:00Z", "question"),
    ];
    const { rows, unanswered } = progressOf([ reb ], [ review(reb.path, { tags: [ "changes-requested" ],
      letters: [ sentBack("2026-11-19T10:00:00Z") ], issues }) ], study(), options);

    expect(rows[0].issues?.map(issue => issue.id)).toEqual(issues.map(issue => issue.id));
    expect(unanswered).toBe(1);
  });

  it("counts a consulting group's issues as questions when they do not say", () => {
    const { rows } = progressOf([ rqi ], [ review(rqi.path, { tags: [ "changes-requested" ],
      letters: [ sentBack("2026-11-19T10:00:00Z") ], issues: [ point("2026-11-18T10:00:00Z") ] }) ], study(), options);

    expect(rows[0]).toMatchObject({ detail: "Sent back 11-19 · 1 question", letter: { action: "Read the message" } });
  });

  it("says the team's answers to a group are in review once the team answered that group, whoever else waits", () => {
    const back = review(reb.path, { tags: [ "changes-requested" ], letters: [ sentBack("2026-11-19T10:00:00Z") ] });
    const digitalBack = review(digital.path, { tags: [ "changes-requested" ],
      letters: [ sentBack("2026-11-20T10:00:00Z") ] });
    const { rows } = progressOf([ reb, digital ], [ back, digitalBack ],
      study({ answeredAt: { reb: "2026-11-23T10:00:00Z" } }), options);

    expect(rows.map(row => row.stage)).toEqual([ "answered", "back" ]);
  });

  it("says the team's answers are in review once it sent the study again after the group asked", () => {
    const { rows } = progressOf([ reb ], [ review(reb.path, { tags: [ "changes-requested" ],
      letters: [ sentBack("2026-11-19T10:00:00Z") ] }) ], study({ resubmittedAt: "2026-11-23T10:00:00Z" }), options);

    expect(rows[0]).toMatchObject({ stage: "answered", detail: "You answered 11-23 · sent back 11-19" });
  });

  it("gives an approval its date, how long it lasts and its decision letter, and a consulting group's review", () => {
    const approved = { outcome: "approved", at: "2026-11-20T10:00:00Z", text: "Approved." };
    const { rows, done } = progressOf([ reb, rqi, digital ], [
      review(reb.path, { tags: [ "approved" ], letters: [ approved ] }),
      review(rqi.path, { tags: [ "approved" ], letters: [ approved ] }),
      review(digital.path),
    ], study({ approvedAt: { reb: "2026-11-21T10:00:00Z" }, approvedUntil: { reb: "2027-11-21T05:00:00Z" } }),
    options);

    expect(rows.slice(0, 2)).toMatchObject([
      { stage: "approved", detail: "11-21 · valid until 2027-11-21", letter: { action: "Read the decision letter" } },
      { stage: "reviewed", detail: "11-20", letter: { action: "Read the message" } },
    ]);
    expect(done).toBe(2);
  });

  it("counts a rejection as done", () => {
    const { rows, done } = progressOf([ digital ], [ review(digital.path, { tags: [ "rejected" ],
      letters: [ { outcome: "rejected", at: "2026-11-22T10:00:00Z", text: "No." } ] }) ], study(), options);

    expect(rows[0]).toMatchObject({ stage: "rejected", detail: "11-22" });
    expect(done).toBe(1);
  });

  it("lists the questions a group asked while it reviews apart from its rounds, for the team to answer meanwhile", () => {
    const asked = point("2026-11-18T10:00:00Z", "question", { asked: "2026-11-19T10:00:00Z" });
    const answered = point("2026-11-18T11:00:00Z", "question", { asked: "2026-11-19T09:00:00Z", answer: "Yes." });
    const { rows, unanswered } = progressOf([ reb ], [ review(reb.path, { issues: [ asked, answered ] }) ], study(),
      options);

    expect(rows[0]).toMatchObject({ stage: "in-review", detail: "Since 11-17 · 1 question for you" });
    expect(rows[0].asked?.map(issue => issue.id)).toEqual([ answered.id, asked.id ]);
    expect(unanswered).toBe(1);
  });

  it("leaves a question asked out of the round sent back, since it was answered apart", () => {
    const asked = point("2026-11-18T10:00:00Z", "question", { asked: "2026-11-18T12:00:00Z" });
    const change = point("2026-11-18T10:00:00Z", "required-change");
    const { rows } = progressOf([ reb ], [ review(reb.path, { tags: [ "changes-requested" ],
      letters: [ sentBack("2026-11-19T10:00:00Z") ], issues: [ asked, change ] }) ], study(), options);

    expect(rows[0].issues?.map(issue => issue.id)).toEqual([ change.id ]);
    expect(rows[0].asked?.map(issue => issue.id)).toEqual([ asked.id ]);
  });

  it("counts each group's own clock down while it runs, not while it is paused, nor once the group decided", () => {
    const clocks = { reb: { due: "2026-12-01T12:00:00Z" }, digital: { due: "2026-12-03T12:00:00Z",
      pausedAt: "2026-11-25T12:00:00Z" }, rqi: { due: "2026-12-02T12:00:00Z" } };
    const { rows } = progressOf([ reb, digital, rqi ], [ review(rqi.path, { tags: [ "approved" ] }) ],
      study({ clocks }), options);

    expect(rows.map(row => row.clock?.due)).toEqual([ "2026-12-01T12:00:00Z", undefined, undefined ]);
  });
});

describe("describeIssues", () => {
  it("lists required changes, then questions, then suggestions", () => {
    expect(describeIssues([ "suggestion", "question", "required-change", "suggestion" ]))
      .toBe("1 required change, 1 question and 2 suggestions");
    expect(describeIssues([])).toBe("");
  });
});

describe("reviewsOf and studyOf", () => {
  // PRETOTYPE
  it("read a point the team was sent as it was sent, with their answer held since", () => {
    const submission = {
      "jcr:primaryType": "sub:Submission",
      "review-reb": {
        "sling:resourceType": "sub/Review", requirement: { "@path": "/S/v1/reb" }, tags: [ "changes-requested" ],
        issue0: { "sling:resourceType": "sub/Comment", "@path": "/s/review-reb/issue0", text: "Edited since",
          "jcr:created": "2026-11-18T10:00:00Z" },
      },
      conversations: {
        "sling:resourceType": "sub/Conversations",
        team: {
          "sling:resourceType": "sub/Lane", audience: "team",
          thread: {
            "sling:resourceType": "sub/Thread", origin: "/s/review-reb/issue0",
            sent: { "sling:resourceType": "sub/Message", text: "As sent", side: "reviewers",
              sentAt: "2026-11-19T10:00:00Z", "jcr:created": "2026-11-19T10:00:00Z" },
            answer: { "sling:resourceType": "sub/Message", text: "Our answer", side: "team", status: "answered",
              held: true, "jcr:created": "2026-11-20T10:00:00Z" },
          },
        },
      },
    };

    const [ issue ] = reviewsOf(submission)[0].issues;
    expect(issue).toMatchObject({ id: "/s/review-reb/issue0", text: "As sent", at: "2026-11-18T10:00:00Z",
      subjects: [], answer: "Our answer", status: "answered" });
    // The team reads the point as sent, then its own answer, not sent yet
    expect(issue.timeline?.map(entry => [ entry.side, entry.text, entry.held === true ]))
      .toEqual([ [ "reviewers", "As sent", false ], [ "team", "Our answer", true ] ]);
  });

  it("read a submission's reviews, letters, issues and approval dates", () => {
    const submission = {
      "jcr:primaryType": "sub:Submission",
      rebApprovedAt: "2026-11-21T10:00:00Z",
      rebReviewDue: "2026-12-01T12:00:00Z",
      "review-reb": {
        "sling:resourceType": "sub/Review",
        requirement: { "@path": "/S/v1/reb" },
        tags: [ "approved" ],
        "jcr:created": "2026-11-28T10:00:00Z",
        dated: "2026-11-17T10:00:00Z",
        issue0: { "sling:resourceType": "sub/Comment", tags: [ "major", "question" ], "jcr:created": "2026-11-18T10:00:00Z" },
        decision: { "sling:resourceType": "sub/Comment", decision: "approved", text: "Approved.",
          "jcr:created": "2026-11-21T10:00:00Z" },
      },
    };

    expect(reviewsOf(submission)).toEqual([ { requirement: "/S/v1/reb", tags: [ "approved" ],
      openedAt: "2026-11-17T10:00:00Z", letters: [ { outcome: "approved", at: "2026-11-21T10:00:00Z", text: "Approved." } ],
      issues: [ { id: "", text: "", at: "2026-11-18T10:00:00Z", nature: "question", severity: "major", subjects: [] } ] } ]);
    expect(studyOf(submission, [ reb, rqi ])).toEqual({ resubmittedAt: undefined,
      clocks: { reb: { due: "2026-12-01T12:00:00Z", pausedAt: undefined }, rqi: { due: undefined, pausedAt: undefined } },
      approvedAt: { reb: "2026-11-21T10:00:00Z" }, approvedUntil: {}, answeredAt: {},
      answering: {} });
  });
});
