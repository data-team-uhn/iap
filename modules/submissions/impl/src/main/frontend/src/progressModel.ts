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

import { NATURES, resubmittedAt, SEVERITIES, type Nature, type TimelineEntry } from "./review/reviewData";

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
// The stages a group is done in
export const FINAL_STAGES: readonly Stage[] = FINAL;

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

// PRETOTYPE: where the study team says a point stands: answered, waiting on the sponsor, or needing the PI
export const TEAM_STATUSES = [ "answered", "sponsor-pending", "needs-pi" ] as const;
export type TeamStatus = typeof TEAM_STATUSES[number];
export const TEAM_STATUS_NAMES: Record<TeamStatus, string> = { answered: "Answered", "sponsor-pending": "Sponsor pending",
  "needs-pi": "Needs PI input" };
// As the tags colour them: answered in the approvals' green, waiting in the brown of changes requested or the purple of
// being in review
export const TEAM_STATUS_COLOURS: Record<TeamStatus, string> = { answered: "#2e7d32", "sponsor-pending": "#8a5410",
  "needs-pi": "#55408f" };

// A point a reviewer raised, with the study team's answer to it, if any
export interface ProgressIssue {
  id: string;
  text: string;
  nature?: Nature;
  severity?: string;
  at: string;
  // The answers and documents it is about, by UUID
  subjects: string[];
  answer?: string;
  status?: TeamStatus;
  // PRETOTYPE: asked of the team while the study stays in review, when; answered there, never in a round
  asked?: string;
  // PRETOTYPE: what went between the team and the reviewers about it, as the team reads it, oldest first; its
  // conversation, by path, and whether the team has read what the reviewers sent there since
  timeline?: TimelineEntry[];
  threadPath?: string;
  unread?: boolean;
}

// One reviewer's review of an approval
export interface ProgressReview {
  requirement: string;
  tags: string[];
  openedAt?: string;
  letters: SentLetter[];
  issues: ProgressIssue[];
}

export interface ProgressStudy {
  resubmittedAt?: string;
  // By approval name: when the team last answered the group, and the team's task answering it, open now
  answeredAt?: Record<string, string>;
  answering?: Record<string, string>;
  // By approval name, each group's review clock, as its workflow keeps it
  clocks: Partial<Record<string, { due?: string; pausedAt?: string }>>;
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
  // The points of the round the group sent the study back with, while they wait on the team or its answers
  issues?: ProgressIssue[];
  // PRETOTYPE: the questions the group asked while the study stays in review, oldest first
  asked?: ProgressIssue[];
  // The group's review clock, while it runs, until the group is done
  clock?: { due: string; pausedAt?: string };
}

// Whether the team has said something about a point: answered it, or said what it waits on
export const isAnswered = (issue: ProgressIssue) => Boolean(issue.answer) || issue.status !== undefined;

export interface Progress {
  rows: ProgressRow[];
  done: number;
  // How many points sent back still wait on the team's answer
  unanswered: number;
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

// As the letters and emails list the points: required changes first, the most severe first, then questions, then
// suggestions
const NATURE_ORDER: Nature[] = [ "required-change", "question", "suggestion" ];
const byLetterOrder = (a: ProgressIssue, b: ProgressIssue) => NATURE_ORDER.indexOf(a.nature ?? "required-change")
  - NATURE_ORDER.indexOf(b.nature ?? "required-change")
  || SEVERITIES.indexOf((a.severity ?? "minor") as typeof SEVERITIES[number])
  - SEVERITIES.indexOf((b.severity ?? "minor") as typeof SEVERITIES[number]);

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
    const since = time(sentBack.at(-2)?.at);
    const round = reviews.flatMap(review => review.issues)
      .filter(issue => !issue.asked && time(issue.at) <= time(lastSent.at) && !(time(issue.at) <= since))
      .map(issue => ({ ...issue, nature: issue.nature ?? (approval.consulting ? "question" : "required-change") }))
      .sort(byLetterOrder);
    if (time(study.answeredAt?.[name] ?? study.resubmittedAt) > time(lastSent.at)) {
      return { name, label, stage: "answered", issues: round,
        detail: `You answered ${day(study.answeredAt?.[name] ?? study.resubmittedAt ?? "")} · sent back `
          + day(lastSent.at), ...letter(read) };
    }
    const counts = describeIssues(round.map(issue => issue.nature));
    return { name, label, stage: "back", issues: round,
      detail: [ `Sent back ${day(lastSent.at)}`, counts ].filter(Boolean).join(" · "), ...letter(read) };
  }
  if (reviews.length > 0) {
    const opened = reviews.map(review => review.openedAt).filter(Boolean).sort().at(0);
    return { name, label, stage: "in-review", detail: opened && `Since ${day(opened)}` };
  }
  return { name, label, stage: "not-started" };
}

export function progressOf(approvals: ProgressApproval[], reviews: ProgressReview[], study: ProgressStudy,
  { day = shortDay, long = longDay }: { day?: Day; long?: Day } = {}): Progress {
  const rows = approvals.map(approval => {
    const theirs = reviews.filter(review => review.requirement === approval.path);
    const decided = rowOf(approval, theirs, study, day, long);
    // The questions the group asked while it reviews, to answer until it is done, said along its line meanwhile
    const asked = theirs.flatMap(review => review.issues).filter(issue => issue.asked)
      .sort((a, b) => time(a.asked) - time(b.asked));
    const toAnswer = FINAL.includes(decided.stage) ? 0 : asked.filter(issue => !isAnswered(issue)).length;
    const row = asked.length === 0 ? decided : { ...decided, asked,
      detail: [ decided.detail, toAnswer ? `${toAnswer} ${toAnswer === 1 ? "question" : "questions"} for you` : "" ]
        .filter(Boolean).join(" · ") };
    const clock = study.clocks[approval.name];
    // A group's clock counts down while it reviews; paused while the study is with the team, which it does not need
    // telling, and done with once the group decided
    return clock?.due && !clock.pausedAt && !FINAL.includes(row.stage) ? { ...row, clock: { due: clock.due } } : row;
  });
  const done = rows.filter(row => FINAL.includes(row.stage)).length;
  const unanswered = [ ...rows.filter(row => row.stage === "back").flatMap(row => row.issues ?? []),
    ...rows.filter(row => !FINAL.includes(row.stage)).flatMap(row => row.asked ?? []) ]
    .filter(issue => !isAnswered(issue)).length;
  return { rows, done, unanswered };
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const tagsOf = (node: SerializedNode) => (Array.isArray(node.tags) ? node.tags.map(String) : []);
// The seed back-dates what it writes in `dated`, which the review pages prefer over the creation time
const createdAt = (node: SerializedNode) => text(node.dated) || text(node["jcr:created"]);

// PRETOTYPE. What became of each point sent to the study team, by the point's path, from its conversation with them:
// its words as they were sent, when, whether it was asked while the study stayed in review, and the team's answer
// since the group last followed it up
interface SentPoint { text: string; at: string; asked: boolean; answer?: string; status?: string;
  timeline: TimelineEntry[]; threadPath: string; unread: boolean }

// PRETOTYPE: whether the study team's author has not read what the reviewers sent in a conversation since they last did
function unreadByTeam(thread: SerializedNode, messages: SerializedNode[], team: string): boolean {
  const reads = isNode(thread.reads) ? thread.reads : {};
  const read = text(reads[team]);
  return messages.some(message => text(message.side) !== "team" && message.held !== true
    && (!read || Date.parse(createdAt(message)) > Date.parse(read)));
}

function sentPoints(submission: SerializedNode): Map<string, SentPoint> {
  const conversations = isNode(submission.conversations) ? submission.conversations : undefined;
  const team = conversations && isNode(conversations.team) ? conversations.team : undefined;
  const found = new Map<string, SentPoint>();
  for (const thread of team ? childrenOfType(team, "sub/Thread") : []) {
    // The reviewers' follow-ups not sent yet are theirs alone
    const messages = childrenOfType(thread, "sub/Message")
      .filter(message => message.held !== true || text(message.side) === "team")
      .sort((a, b) => Date.parse(createdAt(a)) - Date.parse(createdAt(b)));
    const first = messages.at(0);
    const rest = messages.slice(1);
    // The team's answer since the group last followed the point up; a question the team asked, and the reviewers'
    // answer to it, go between the rounds
    let answer: SerializedNode | undefined;
    let questioned = false;
    for (const message of rest) {
      if (text(message.side) === "team" && message.question === true) {
        questioned = true;
      } else if (text(message.side) !== "team" && questioned) {
        questioned = false;
      } else {
        answer = text(message.side) === "team" ? message : undefined;
      }
    }
    found.set(text(thread.origin), { text: first ? text(first.text) : "",
      at: first ? text(first.sentAt) || createdAt(first) : "", asked: thread.asked === true,
      answer: answer ? text(answer.text) || undefined : undefined,
      status: answer ? text(answer.status) || undefined : undefined,
      threadPath: text(thread["@path"]), unread: unreadByTeam(thread, messages, text(submission.createdBy)),
      timeline: messages.map((message, index) => ({ path: text(message["@path"]), text: text(message.text),
        author: text(message.author), created: createdAt(message), internal: false,
        side: text(message.side) === "team" ? "team" as const : "reviewers" as const, mine: false,
        held: message.held === true || undefined, sentAt: text(message.sentAt) || undefined,
        round: typeof message.round === "number" ? message.round : undefined,
        status: text(message.status) || undefined, first: index === 0 || undefined })) });
  }
  return found;
}

// The reviews of a submission's deep serialization, in the shape the progress reads
export function reviewsOf(submission: SerializedNode): ProgressReview[] {
  const sent = sentPoints(submission);
  return childrenOfType(submission, "sub/Review").map(review => {
    const comments = childrenOfType(review, "sub/Comment");
    return {
      requirement: isNode(review.requirement) ? text(review.requirement["@path"]) : text(review.requirement),
      tags: tagsOf(review),
      openedAt: createdAt(review) || undefined,
      letters: comments.filter(one => text(one.decision))
        .map(one => ({ outcome: text(one.decision), at: createdAt(one), text: text(one.text) })),
      issues: comments.filter(one => !text(one.decision)).map(one => {
        // PRETOTYPE: a point the team was sent reads as it was sent
        const sentAs = sent.get(text(one["@path"]));
        const answer = sentAs?.answer === undefined ? undefined : { text: sentAs.answer };
        const status = TEAM_STATUSES.find(each => each === sentAs?.status);
        return { id: text(one["@path"]), text: sentAs ? sentAs.text : text(one.text), at: createdAt(one),
          nature: NATURES.find(nature => tagsOf(one).includes(nature)),
          severity: SEVERITIES.find(severity => tagsOf(one).includes(severity)),
          subjects: (Array.isArray(one.subjects) ? one.subjects : []).map(subject => text(isNode(subject)
            ? subject["jcr:uuid"] : subject)).filter(Boolean),
          ...answer ? { answer: text(answer.text) } : {}, ...status ? { status } : {},
          ...sentAs?.asked ? { asked: sentAs.at } : text(one.askedAt) ? { asked: text(one.askedAt) } : {},
          ...sentAs ? { timeline: sentAs.timeline, threadPath: sentAs.threadPath, unread: sentAs.unread } : {} };
      }),
    };
  });
}

// The team's tasks answering the reviewer groups, by approval name: the REB's is `respond`, another group's
// `<approval>Respond`, as the demo's workflow names them
function respondTasks(submission: SerializedNode) {
  const instances = isNode(submission["wf:instances"]) ? Object.values(submission["wf:instances"]).filter(isNode) : [];
  return instances.flatMap(instance => Object.values(instance).filter(isNode))
    .filter(task => task["jcr:primaryType"] === "wf:TaskInstance" && /(^r|R)espond$/.test(text(task.taskDefinitionId)))
    .map(task => ({ approval: text(task.taskDefinitionId) === "respond" ? "reb"
      : text(task.taskDefinitionId).replace(/Respond$/, ""), path: text(task["@path"]), status: text(task.status),
    endTime: text(task.endTime) }));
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
    // As the seed dates it, or else when the team's task answering the reviewers last ended
    resubmittedAt: resubmittedAt(submission),
    clocks: Object.fromEntries(approvals.map(approval => [ approval.name, {
      due: text(submission[`${approval.name}ReviewDue`]) || undefined,
      pausedAt: text(submission[`${approval.name}ReviewPausedAt`]) || undefined } ])),
    approvedAt: dates("ApprovedAt"),
    approvedUntil: dates("ApprovedUntil"),
    answeredAt: Object.fromEntries(respondTasks(submission).filter(task => task.status === "completed" && task.endTime)
      .sort((a, b) => Date.parse(a.endTime) - Date.parse(b.endTime)).map(task => [ task.approval, task.endTime ])),
    answering: Object.fromEntries(respondTasks(submission).filter(task => [ "created", "active" ].includes(task.status))
      .map(task => [ task.approval, task.path ])),
  };
}

// The points the groups that sent the study back wait on the team to answer, read from the submission alone: how many,
// and how many the team has said something about; nothing while no group waits on it
export function answersDue(submission: SerializedNode): { total: number; answered: number } | undefined {
  const reviews = reviewsOf(submission);
  const requirements = [ ...new Set(reviews.map(review => review.requirement)) ]
    .map(path => ({ name: path.split("/").at(-1) ?? path, path, label: "", consulting: false, lettered: false }));
  const back = progressOf(requirements, reviews, studyOf(submission, requirements)).rows
    .filter(row => row.stage === "back");
  const points = back.flatMap(row => row.issues ?? []);
  return back.length > 0 ? { total: points.length, answered: points.filter(isAnswered).length } : undefined;
}
