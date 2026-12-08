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

import { parseReview } from "@iap/submissions/review/reviewData";

// PRETOTYPE: a point the REB sent the study team, as the team answered and the group followed it up, and a comment
// among the group's reviewers
const submission = {
  "jcr:primaryType": "sub:Submission",
  review: {
    "jcr:primaryType": "sub:Review", "sling:resourceType": "sub/Review", reviewer: "reb-reviewer",
    group: "reb-reviewers", tags: [ "changes-requested" ],
    point: { "jcr:primaryType": "sub:Comment", "@path": "/s/review/point", text: "The wording as it stands now",
      author: "reb-reviewer", "jcr:created": "2026-11-01T10:00:00Z" },
  },
  conversations: {
    "jcr:primaryType": "sub:Conversations", "sling:resourceType": "sub/Conversations",
    team: {
      "jcr:primaryType": "sub:Lane", audience: "team",
      thread: {
        "jcr:primaryType": "sub:Thread", "@path": "/s/conversations/team/thread", origin: "/s/review/point",
        author: "reb-reviewer", round: 1,
        sent: { "jcr:primaryType": "sub:Message", text: "The wording as sent", author: "reb-reviewer",
          side: "reviewers", sentAt: "2026-11-02T10:00:00Z", "jcr:created": "2026-11-02T10:00:00Z" },
        answer: { "jcr:primaryType": "sub:Message", "@path": "/s/a", text: "Our first answer", author: "researcher",
          side: "team", status: "answered", "jcr:created": "2026-11-03T10:00:00Z" },
        followUp: { "jcr:primaryType": "sub:Message", "@path": "/s/f", text: "Please say who keeps the key",
          author: "reb-reviewer", side: "reviewers", held: true, "jcr:created": "2026-11-04T10:00:00Z" },
        again: { "jcr:primaryType": "sub:Message", "@path": "/s/b", text: "The PI keeps it", author: "researcher",
          side: "team", status: "needs-pi", held: true, "jcr:created": "2026-11-05T10:00:00Z" },
      },
    },
    "group-reb-reviewers": {
      "jcr:primaryType": "sub:Lane", audience: "group", group: "reb-reviewers",
      chat: {
        "jcr:primaryType": "sub:Thread", "@path": "/s/conversations/group-reb-reviewers/chat", author: "reb-reviewer-2",
        first: { "jcr:primaryType": "sub:Message", text: "Do we still accept a waiver here?", author: "reb-reviewer-2",
          "jcr:created": "2026-11-01T09:00:00Z" },
        reply: { "jcr:primaryType": "sub:Message", "@path": "/s/r", text: "Only with a plan", author: "reb-reviewer",
          "jcr:created": "2026-11-01T11:00:00Z" },
      },
    },
  },
};

describe("parseReview, PRETOTYPE conversations", () => {
  it("keeps a question the team asked, and the reviewers' answer, out of the point's answer and follow-ups", () => {
    const thread = submission.conversations.team.thread;
    const team = submission.conversations.team;
    const asked = { ...submission, conversations: { ...submission.conversations, team: { ...team,
      thread: { ...thread,
        question: { "jcr:primaryType": "sub:Message", "@path": "/s/q", text: "Is a separate form needed?",
          author: "researcher", side: "team", question: true, sentAt: "2026-11-06T10:00:00Z",
          "jcr:created": "2026-11-06T10:00:00Z" },
        reply: { "jcr:primaryType": "sub:Message", "@path": "/s/qr", text: "No", author: "reb-reviewer",
          side: "reviewers", sentAt: "2026-11-06T11:00:00Z", "jcr:created": "2026-11-06T11:00:00Z" } } } } };
    const point = parseReview(asked, "/S/v1", "reb-reviewer").notes.find(note => note.id === "/s/review/point");

    expect(point?.replies.map(reply => reply.text)).toEqual([ "Please say who keeps the key" ]);
    expect(point?.timeline?.filter(entry => entry.aside).map(entry => entry.text)).toEqual([
      "Is a separate form needed?", "No" ]);
  });

  it("reads a point sent to the study team as reviewers see it: the team's answers sent, their own follow-ups", () => {
    const point = parseReview(submission, "/S/v1", "reb-reviewer").notes.find(note => note.id === "/s/review/point");

    // The team's second answer is not sent yet, so its reviewers do not see it
    expect(point).toMatchObject({ kind: "issue", text: "The wording as it stands now", sent: "2026-11-02T10:00:00Z",
      teamAnswer: undefined });
    expect(point?.replies).toEqual([ expect.objectContaining({ text: "Please say who keeps the key", followUp: true,
      response: "Our first answer" }) ]);
    expect(point?.timeline?.map(entry => [ entry.side, entry.text, entry.held === true, entry.first === true ]))
      .toEqual([ [ "reviewers", "The wording as sent", false, true ], [ "team", "Our first answer", false, false ],
        [ "reviewers", "Please say who keeps the key", true, false ] ]);
  });

  it("reads a point sent to the study team as the team sees it: what reviewers sent, their own answers", () => {
    const point = parseReview(submission, "/S/v1", "", undefined, "reb-reviewers", true).notes
      .find(note => note.id === "/s/review/point");

    expect(point).toMatchObject({ teamAnswer: "The PI keeps it", teamStatus: "needs-pi" });
    expect(point?.timeline?.map(entry => entry.text)).toEqual([ "The wording as sent", "Our first answer",
      "The PI keeps it" ]);
  });

  it("reads a conversation among a group's reviewers as a comment for the group", () => {
    const chat = parseReview(submission, "/S/v1", "reb-reviewer").notes
      .find(note => note.id === "/s/conversations/group-reb-reviewers/chat");

    expect(chat).toMatchObject({ kind: "comment", text: "Do we still accept a waiver here?", author: "reb-reviewer-2",
      visibility: { level: "group", audience: [] }, group: "reb-reviewers" });
    expect(chat?.replies.map(reply => reply.text)).toEqual([ "Only with a plan" ]);
  });
});
