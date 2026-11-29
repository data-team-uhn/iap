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

// PRETOTYPE. Where a submitted study stands with each reviewer group, as its study team reads it.

import { type SerializedNode, childrenOfType, isNode } from "@iap/frontend-commons/serializedNode";

import { NATURES, type Nature } from "./review/reviewData";
import { getCountdown } from "./review/reviewModel";

export type Stage = "not-started" | "in-review" | "back" | "answered" | "approved" | "reviewed" | "rejected";

export const STAGE_NAMES: Record<Stage, string> = {
  "not-started": "Not started yet",
  "in-review": "In review",
  back: "Back with you",
  answered: "Your answers are in review",
  approved: "Approved",
  reviewed: "Reviewed",
  rejected: "Not approved",
};

const FINAL: Stage[] = [ "approved", "reviewed", "rejected" ];

// An approval the study needs, and how its group works: consulting groups review rather than approve, and some
// groups write a letter rather than a message
export interface ProgressApproval {
  name: string;
  path: string;
  label: string;
  consulting: boolean;
  lettered: boolean;
}

export interface SentLetter {
  outcome: string;
  at: string;
  text: string;
}

// One reviewer's review of an approval
export interface ProgressReview {
  requirement: string;
  tags: string[];
  openedAt?: string;
  letters: SentLetter[];
  issues: { nature?: Nature; at: string }[];
}

export interface ProgressStudy {
  resubmittedAt?: string;
  reviewDue?: string;
  reviewPausedAt?: string;
  // By approval name, when the group approved and, for an approval that ends, until when
  approvedAt: Record<string, string>;
  approvedUntil: Record<string, string>;
}

export interface ProgressRow {
  name: string;
  label: string;
  stage: Stage;
  detail?: string;
  letter?: { action: string; text: string };
}

export interface Progress {
  rows: ProgressRow[];
  done: number;
  clock?: string;
}

type Day = (iso: string) => string;

const shortDay: Day = iso => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const longDay: Day = iso => new Date(iso).toLocaleDateString(undefined,
  { month: "short", day: "numeric", year: "numeric" });

const time = (iso: string | undefined) => (iso ? Date.parse(iso) : Number.NaN);

const COUNTED: Record<Nature, [string, string]> = {
  "required-change": [ "required change", "required changes" ],
  question: [ "question", "questions" ],
  suggestion: [ "suggestion", "suggestions" ],
};

// "3 required changes, 1 question and 2 suggestions"
export function describeIssues(natures: Nature[]): string {
  const parts = [ "required-change", "question", "suggestion" ].flatMap(nature => {
    const count = natures.filter(one => one === nature).length;
    const [ one, many ] = COUNTED[nature as Nature];
    return count ? [ `${count} ${count === 1 ? one : many}` ] : [];
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}` : parts[0] ?? "";
}

function rowOf(approval: ProgressApproval, reviews: ProgressReview[], study: ProgressStudy,
  day: Day, long: Day): ProgressRow {
  const { name, label } = approval;
  const tags = new Set(reviews.flatMap(review => review.tags));
  const letters = reviews.flatMap(review => review.letters).sort((a, b) => time(a.at) - time(b.at));
  const latest = letters.at(-1);
  const letter = (action: string) => (latest ? { letter: { action, text: latest.text } } : {});
  const read = approval.lettered ? "Read the letter" : "Read the message";

  if (tags.has("rejected")) {
    const decided = letters.filter(one => one.outcome === "rejected").at(-1)?.at;
    return { name, label, stage: "rejected", detail: decided && day(decided), ...letter(read) };
  }
  if (tags.has("approved") || study.approvedAt[name]) {
    const at = study.approvedAt[name] ?? letters.filter(one => one.outcome === "approved").at(-1)?.at;
    const until = study.approvedUntil[name];
    const detail = [ at && day(at), until && `valid until ${long(until)}` ].filter(Boolean).join(" · ");
    return { name, label, stage: approval.consulting ? "reviewed" : "approved", detail: detail || undefined,
      ...letter(approval.lettered ? "Read the decision letter" : read) };
  }
  const sentBack = letters.filter(one => one.outcome === "changes-requested");
  const lastSent = sentBack.at(-1);
  if (lastSent) {
    if (time(study.resubmittedAt) > time(lastSent.at)) {
      return { name, label, stage: "answered",
        detail: `You answered ${day(study.resubmittedAt ?? "")} · sent back ${day(lastSent.at)}`, ...letter(read) };
    }
    const since = time(sentBack.at(-2)?.at);
    const sent = reviews.flatMap(review => review.issues)
      .filter(issue => time(issue.at) <= time(lastSent.at) && !(time(issue.at) <= since))
      .map(issue => issue.nature ?? (approval.consulting ? "question" : "required-change"));
    const counts = describeIssues(sent);
    return { name, label, stage: "back",
      detail: [ `Sent back ${day(lastSent.at)}`, counts ].filter(Boolean).join(" · "), ...letter(read) };
  }
  if (reviews.length > 0) {
    const opened = reviews.map(review => review.openedAt).filter(Boolean).sort().at(0);
    return { name, label, stage: "in-review", detail: opened && `Since ${day(opened)}` };
  }
  return { name, label, stage: "not-started" };
}

// What the review clock says to the study team; nothing once every group is done
function clockOf(study: ProgressStudy, finished: boolean, day: Day, now: Date): string | undefined {
  const countdown = finished ? undefined : getCountdown(study.reviewDue, study.reviewPausedAt, now);
  if (!countdown) {
    return undefined;
  }
  if (countdown.paused) {
    return "The reviewers' clock is paused while the study is with you.";
  }
  if (countdown.days < 0) {
    return `The reviews are ${countdown.brief}.`;
  }
  const due = day(study.reviewDue ?? "");
  return countdown.days === 0 ? `The reviews are due today, ${due}.` : `The reviews are due ${due}, in ${countdown.brief}.`;
}

export function progressOf(approvals: ProgressApproval[], reviews: ProgressReview[], study: ProgressStudy,
  { day = shortDay, long = longDay, now = new Date() }: { day?: Day; long?: Day; now?: Date } = {}): Progress {
  const rows = approvals.map(approval => rowOf(approval,
    reviews.filter(review => review.requirement === approval.path), study, day, long));
  const done = rows.filter(row => FINAL.includes(row.stage)).length;
  return { rows, done, clock: clockOf(study, done === rows.length, day, now) };
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const tagsOf = (node: SerializedNode) => (Array.isArray(node.tags) ? node.tags.map(String) : []);
// The seed back-dates what it writes in `dated`, which the review pages prefer over the creation time
const createdAt = (node: SerializedNode) => text(node.dated) || text(node["jcr:created"]);

// The reviews of a submission's deep serialization, in the shape the progress reads
export function reviewsOf(submission: SerializedNode): ProgressReview[] {
  return childrenOfType(submission, "sub/Review").map(review => {
    const comments = childrenOfType(review, "sub/Comment");
    return {
      requirement: isNode(review.requirement) ? text(review.requirement["@path"]) : text(review.requirement),
      tags: tagsOf(review),
      openedAt: createdAt(review) || undefined,
      letters: comments.filter(one => text(one.decision))
        .map(one => ({ outcome: text(one.decision), at: createdAt(one), text: text(one.text) })),
      issues: comments.filter(one => !text(one.decision))
        .map(one => ({ nature: NATURES.find(nature => tagsOf(one).includes(nature)), at: createdAt(one) })),
    };
  });
}

// What the submission records about its review: the clock, the round, and each approval's dates
export function studyOf(submission: SerializedNode, approvals: ProgressApproval[]): ProgressStudy {
  const dates = (suffix: string) => {
    const found: Record<string, string> = {};
    approvals.forEach(approval => {
      const value = text(submission[approval.name + suffix]);
      if (value) {
        found[approval.name] = value;
      }
    });
    return found;
  };
  return {
    resubmittedAt: text(submission.resubmittedAt) || undefined,
    reviewDue: text(submission.reviewDue) || undefined,
    reviewPausedAt: text(submission.reviewPausedAt) || undefined,
    approvedAt: dates("ApprovedAt"),
    approvedUntil: dates("ApprovedUntil"),
  };
}
