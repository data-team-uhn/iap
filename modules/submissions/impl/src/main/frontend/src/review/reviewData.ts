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

import type { PassageKind } from "@iap/documents-pdf-viewer/marksModel";
import type { RevisionChange } from "@iap/documents-pdf-viewer/revisionDiffModel";

import { isFormRequirement, isQuestion, type FormItem, type Requirement } from "../submissionForm";
import { visibilityOf, type Visibility } from "./commentVisibility";

import type { Message } from "./reviewModel";

// PRETOTYPE. A submission as its review screen reads it: the answers and documents, which reviewer groups each
// question and document matters to, and everything written about them, as notes of five kinds.

type Node = Record<string, unknown>;

// An issue is the reviewer's own, what their letter holds; another reviewer's, of their group or another, is apart
// PRETOTYPE: a comment is the reviewers' among themselves, read by whom its visibility says
export type NoteKind = "evidence" | "contradiction" | "aiIssue" | "issue" | "otherIssue" | "comment" | "teamQuestion";

export interface NoteKindInfo {
  kind: NoteKind;
  // What the filter calls it
  label: string;
  // What one of them is called on its card
  single: string;
  // What it is called where the reviewer picks what to write, all of it being theirs
  choice: string;
  mark: PassageKind;
}

export const NOTE_KINDS: NoteKindInfo[] = [
  // PRETOTYPE: on the review screen, what the AI read in the protocol for an answer shows as the passage linked to the
  // answer, when the submitter kept it, or as a contradiction, when the protocol clearly says otherwise; these are
  // always shown. What the AI made says so, by name and by its sparkle
  { kind: "evidence", label: "AI linked answers", single: "AI linked answer", choice: "AI linked answer",
    mark: "evidence" },
  { kind: "contradiction", label: "AI-found mismatches", single: "AI-found mismatch", choice: "AI-found mismatch",
    mark: "warning" },
  { kind: "aiIssue", label: "AI pre-review", single: "AI pre-review", choice: "AI pre-review", mark: "assistant" },
  { kind: "issue", label: "Your issues", single: "Issue", choice: "Issue", mark: "issue" },
  { kind: "comment", label: "Comments", single: "Comment", choice: "Comment", mark: "discussion" },
  { kind: "otherIssue", label: "Others' issues", single: "Issue", choice: "Issue", mark: "otherIssue" },
  // PRETOTYPE: a question the study team asked a reviewer group, about a part of the submission
  { kind: "teamQuestion", label: "From the study team", single: "From the study team", choice: "Question",
    mark: "issue" },
];

export function kindInfo(kind: NoteKind): NoteKindInfo {
  return NOTE_KINDS.find(info => info.kind === kind) ?? NOTE_KINDS[0];
}

// How important a required change is, by its tag
export const SEVERITIES = [ "critical", "major", "medium", "minor" ] as const;
// PRETOTYPE: what each importance is called, as its tag's label says
export const IMPORTANCE_NAMES: Record<string, string> = { critical: "Critical", major: "High", medium: "Medium",
  minor: "Low" };

// PRETOTYPE: what an issue asks of the study team, by its tag: a change they must make, one they may make, or an
// answer. Only a required change is as serious as its severity
export const NATURES = [ "required-change", "suggestion", "question" ] as const;
export type Nature = typeof NATURES[number];
export const NATURE_NAMES: Record<Nature, string> = { "required-change": "Required change", suggestion: "Suggestion",
  question: "Question" };

// How serious an issue is, where it says: a required change's, or what the AI said of a concern
export function severityShown(note: Pick<ReviewNote, "severity" | "nature">): string | undefined {
  return note.nature === undefined || note.nature === "required-change" ? note.severity : undefined;
}

export interface Passage {
  // The document revision quoted, by UUID
  source?: string;
  quote: string;
  prefix?: string;
  suffix?: string;
  page?: number;
}

export interface ReviewNote {
  id: string;
  kind: NoteKind;
  text: string;
  author: string;
  created: string;
  mine: boolean;
  // The answers and documents it is about, by UUID
  subjects: string[];
  passage?: Passage;
  replies: Message[];
  severity?: string;
  // PRETOTYPE: for an issue, whether it is a question or a required change
  nature?: Nature;
  // An AI comment the reviewer settled: the issue they made of it, by path, or "dismissed"
  settled?: string;
  // A note raised as an issue: the issues made of it, by path, with who raised each, by principal name, and whether
  // the reader did
  raisedAs?: { id: string; author: string }[];
  raisedByMe?: boolean;
  // An issue made of a note: that note, by path, and what kind it is, once it is found among the notes
  from?: string;
  fromKind?: NoteKind;
  // An open AI comment: the issues its answers already have, made of other notes, with who raised each
  issuesOnAnswer?: { id: string; author: string }[];
  // PRETOTYPE: who marked it resolved, a comment or an issue; whether the reader dismissed it,
  // an AI comment or a contradiction; and so whether it is done with, shown only when the reader asks
  resolvedBy?: string;
  dismissed?: boolean;
  done?: "dismissed" | "resolved" | "addressed";
  // Another reviewer's issue: the reviewer group they raised it for; a comment, its writer's group; by principal name
  group?: string;
  // PRETOTYPE: a comment's readers
  visibility?: Visibility;
  // PRETOTYPE: an issue of the group left out of its letter, by whom; and when its author last changed its words
  leftOutBy?: string;
  editedAt?: string;
  // The risk an AI issue was raised under, or a reviewer's issue is filed under: its name, and its path
  topic?: string;
  topicPath?: string;
  suggestion?: string;
  // An extracted answer's question, by path, what was read, and how
  question?: string;
  extracted?: string;
  reasoning?: string;
  confidence?: number;
  // How far, in percent, the submitter's answer ended up from the extracted one, once they kept or changed it
  distance?: number;
  // PRETOTYPE: written before the submission was last sent back, about an answer that changed since
  answerChanged?: boolean;
  // PRETOTYPE: one of the reader's issues that went to the study team with a letter, or was asked of them, when it went;
  // it stays as sent
  sent?: string;
  // PRETOTYPE: a question asked of the study team while the study stays in review, when it was asked
  asked?: string;
  // PRETOTYPE: an AI pre-review comment the study team answered before sending, with why they left it as it is
  teamResponse?: string;
  // PRETOTYPE: the policy an issue or an AI comment rests on, and the REB's standard question it raised, by path
  citation?: string;
  standard?: string;
  // PRETOTYPE: the Chair's change to an issue they did not write: who, when, and what it said and was tagged before
  change?: IssueChange;
  // PRETOTYPE: where the study team says the point stands: answered, waiting on the sponsor, or needing the PI; and
  // what they answered
  teamStatus?: string;
  teamAnswer?: string;
  // PRETOTYPE: a point sent to the study team, its conversation in one timeline, oldest first: what reviewers said
  // among themselves and what went between them and the team
  timeline?: TimelineEntry[];
  // PRETOTYPE: a conversation, its thread by path; whether the reader has not read what others wrote in it since they
  // last did; whether its last word is the study team's, which waits on the reviewers; when the study team last read
  // it; and how many have read it, its writer left out
  threadPath?: string;
  unread?: boolean;
  waitingOnUs?: boolean;
  seenByTeam?: string;
  seenBy?: number;
  // PRETOTYPE: what the AI read for a question the study team has not answered yet, for them to confirm
  suggested?: boolean;
}

// PRETOTYPE: one entry of a point's timeline: said among the reviewers (`internal`), or between them and the study team,
// by either side; a message one side holds until it sends its round, which only that side sees; the team's status
export interface TimelineEntry {
  path: string;
  text: string;
  author: string;
  created: string;
  internal: boolean;
  side: "team" | "reviewers";
  mine: boolean;
  held?: boolean;
  sentAt?: string;
  round?: number;
  status?: string;
  // The point itself, as it was sent, which starts the conversation with the team
  first?: boolean;
  // PRETOTYPE: a question the team asked, or the reviewers' answer to it, which went at once, outside the rounds
  aside?: boolean;
}

// PRETOTYPE: what can be asked of the study team while the study stays in review: one of the group's open
// questions, not yet asked nor sent
export const askable = (issue: ReviewNote) => issue.kind === "issue" && issue.nature === "question" && !issue.sent
  && !issue.done;

export interface IssueChange {
  by: string;
  at: string;
  textBefore: string;
  severityBefore?: string;
  natureBefore?: Nature;
}

// PRETOTYPE: one of the REB's standard questions under a risk, the wording the board agreed for what it asks most
export interface StandardQuestion {
  path: string;
  text: string;
  citation?: string;
  nature: Nature;
  severity?: string;
}

export interface ReviewedAnswer {
  path: string;
  uuid: string;
  values: string[];
}

export interface ReviewedDocument {
  uuid: string;
  version: string;
  title: string;
  url: string;
  // PRETOTYPE: every version, in the order they were uploaded, the last being the one above
  versions: DocumentVersionInfo[];
}

export interface DocumentVersionInfo {
  uuid: string;
  // Its place among the document's versions, from 1
  number: number;
  created: string;
  url: string;
  // PRETOTYPE: the approvals that approved this version, by the approval requirement's name, when, and until when
  approvals?: { requirement: string; approvedAt: string; validUntil: string }[];
}

export interface ReviewGroup {
  // The approval requirement, by name, and what it is called
  name: string;
  label: string;
  group: string;
}

export interface ReviewData {
  answers: Map<string, ReviewedAnswer>;
  documents: Map<string, ReviewedDocument>;
  notes: ReviewNote[];
  // The AI pre-review's comments this reviewer has made into issues or dismissed, kept apart from the notes shown
  settledAi: ReviewNote[];
  // The schema part an answer or document UUID stands for
  partOf: Map<string, string>;
  // The AI pre-review: its overall read, and its read of each risk, by the risk's path
  aiSummary?: string;
  assessments: Map<string, string>;
  // The risks the reviewer has marked as considered, by path
  considered: Set<string>;
  // PRETOTYPE: each answer as it was when the submission was last sent back, by question path, when it was; and
  // whether the forms show what changed since, as the reviewer chooses
  before?: Map<string, string[]>;
  changesShown?: boolean;
  // The reviewer's latest decision, and the letters that came with their decisions, latest last
  decided?: Decided;
  letters: Letter[];
  // PRETOTYPE: what the reviewer adds to their letter after its points
  letterRemarks?: string;
  // PRETOTYPE: the reviewer's review waits on the Chair, since when, recommending changes or approval; or the Chair
  // returned it, when, who, saying what
  withChair?: string;
  recommends?: "changes-requested" | "approved";
  returned?: { by: string; at: string; note?: string };
}

export interface Decided {
  outcome: string;
  at: string;
}

export interface Letter {
  outcome: string;
  at: string;
  text: string;
}

const DECISIONS = [ "approved", "changes-requested", "rejected" ];

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => typeof value === "string" ? value : "";
const uuidOf = (value: unknown): string => isNode(value) ? text(value["jcr:uuid"]) : text(value);
const pathOf = (value: unknown): string => isNode(value) ? text(value["@path"]) : text(value);

// An answer's values as text, a boolean or a number written as JSON
function answerValues(node: Node): string[] {
  return (Array.isArray(node.value) ? node.value : [ node.value ])
    .filter(value => value !== undefined && value !== null).map(value => text(value) || JSON.stringify(value));
}

// When a node was made: PRETOTYPE, as the seed dates what it writes for a study's past, the repository's own date
// being set as it is written and not to be changed
const createdAt = (node: Node): string => text(node.dated) || text(node["jcr:created"]);

function childrenOf(node: Node, type: string): Node[] {
  return Object.values(node).filter((child): child is Node => isNode(child) && child["jcr:primaryType"] === type)
    .sort((a, b) => Date.parse(createdAt(a)) - Date.parse(createdAt(b)));
}

function relative(path: string, schema: string): string {
  return path.startsWith(`${schema}/`) ? path.slice(schema.length + 1) : path;
}

function passageOf(node: Node): Passage | undefined {
  const context = childrenOf(node, "sub:Context").at(0);
  if (!context || !text(context.quote)) {
    return undefined;
  }
  return {
    source: uuidOf(context.source) || undefined,
    quote: text(context.quote),
    prefix: text(context.prefix) || undefined,
    suffix: text(context.suffix) || undefined,
    page: typeof context.page === "number" ? context.page : undefined,
  };
}

// The study team's answer to a point is a reply of its own, said apart from the thread
const TEAM_ANSWER = "teamAnswer";

function replies(node: Node, me: string): Message[] {
  return childrenOf(node, "sub:Reply").filter(reply => reply["@name"] !== TEAM_ANSWER).map(reply => ({
    path: text(reply["@path"]), text: text(reply.text), author: text(reply.author),
    created: createdAt(reply), replies: [], mine: reply.author === me, reword: reply.reword === true || undefined,
    followUp: reply.followUp === true || undefined, response: text(reply.response) || undefined,
  }));
}

// PRETOTYPE. When each reader last read a conversation, by user id
const readsOf = (thread: Node): Map<string, string> => {
  const reads = isNode(thread.reads) ? thread.reads : {};
  return new Map(Object.entries(reads).filter(([ name, value ]) => !name.includes(":") && !name.startsWith("@")
    && typeof value === "string")
    .map(([ name, value ]) => [ name, value as string ]));
};

// PRETOTYPE. Whether the reader has not read something others wrote in a conversation since they last read it
const isUnread = (thread: Node, entries: { author: string; created: string; held?: boolean }[], me: string) => {
  const read = readsOf(thread).get(me);
  return entries.some(entry => entry.author !== me && !entry.held
    && (!read || Date.parse(entry.created) > Date.parse(read)));
};

// PRETOTYPE. A conversation's messages, oldest first, the first starting it
const messagesOf = (thread: Node): Node[] => childrenOf(thread, "sub:Message");

const asMessage = (message: Node, me: string): Message => ({ path: text(message["@path"]), text: text(message.text),
  author: text(message.author), created: createdAt(message), replies: [], mine: message.author === me });

// PRETOTYPE. A conversation among reviewers, as the comment the pages show: its first message says it, the others
// answer; its lane says who reads it, and the people it tells are those it was for
function conversation(thread: Node, lane: Node, me: string): ReviewNote {
  const messages = messagesOf(thread);
  const first = messages.at(0);
  const rest = messages.slice(1);
  const mentions = Array.isArray(thread.mentions) ? thread.mentions.map(String) : [];
  const visibility: Visibility = text(lane.audience) === "reviewers" ? { level: "reviewers", audience: [] }
    : mentions.length > 0 ? { level: "people", audience: mentions } : { level: "group", audience: [] };
  const author = text(thread.author);
  return {
    id: text(thread["@path"]), kind: "comment", text: first ? text(first.text) : "", author,
    created: first ? createdAt(first) : createdAt(thread), mine: author === me,
    subjects: Array.isArray(thread.subjects) ? thread.subjects.map(uuidOf).filter(Boolean) : [],
    passage: passageOf(thread), replies: rest.map(message => asMessage(message, me)),
    resolvedBy: text(thread.resolvedBy) || undefined, editedAt: first ? text(first.editedAt) || undefined : undefined,
    visibility, group: text(lane.group) || text(thread.owner) || undefined, threadPath: text(thread["@path"]),
    unread: isUnread(thread, messages.map(message => ({ author: text(message.author),
      created: createdAt(message) })), me),
    seenBy: [ ...readsOf(thread).keys() ].filter(reader => reader !== author).length,
  };
}

// PRETOTYPE. What became of a point sent to the study team, from its conversation with them: when it went, whether
// it was asked while the study stayed in review, the team's answer since the group last followed it up, and each
// follow-up with the answer it follows
interface SentPoint { sent: string; asked: boolean; answer?: string; status?: string; followUps: Message[];
  entries: TimelineEntry[]; thread: Node }

// A message of a thread with the team as a timeline entry
const entryOf = (message: Node, me: string, first = false): TimelineEntry => ({
  path: text(message["@path"]), text: text(message.text), author: text(message.author), created: createdAt(message),
  internal: false, side: text(message.side) === "team" ? "team" : "reviewers", mine: message.author === me,
  held: message.held === true || undefined, sentAt: text(message.sentAt) || undefined,
  round: typeof message.round === "number" ? message.round : undefined, status: text(message.status) || undefined,
  first: first || undefined,
});

// `reviewer`: whether the reader is one of the reviewers, who see what the team sent and what their side holds; the
// team sees what the reviewers sent and what it holds
function sentPoint(thread: Node, me: string, reviewer: boolean): SentPoint {
  const side = reviewer ? "reviewers" : "team";
  const messages = messagesOf(thread).filter(message => message.held !== true
    || (text(message.side) === "team" ? "team" : "reviewers") === side);
  const first = messages.at(0);
  const rest = messages.slice(1);
  let answer: Node | undefined;
  const followUps: Message[] = [];
  // A question the team asked, and the reviewers' answer to it, go between the rounds: neither the team's answer to
  // the point nor the group's follow-up
  const aside = new Set<Node>();
  let questioned = false;
  for (const message of rest) {
    if (text(message.side) === "team" && message.question === true) {
      aside.add(message);
      questioned = true;
    } else if (text(message.side) !== "team" && questioned) {
      aside.add(message);
      questioned = false;
    } else if (text(message.side) === "team") {
      answer = message;
    } else {
      followUps.push({ ...asMessage(message, me), followUp: true, response: answer ? text(answer.text) : undefined });
      answer = undefined;
    }
  }
  return { sent: first ? text(first.sentAt) || createdAt(first) : createdAt(thread), asked: thread.asked === true,
    answer: answer ? text(answer.text) || undefined : undefined,
    status: answer ? text(answer.status) || undefined : undefined, followUps,
    entries: messages.map((message, index) => ({ ...entryOf(message, me, index === 0),
      aside: aside.has(message) || undefined })), thread };
}

// PRETOTYPE. A question the study team started, about parts of the submission, as a note both sides read: its first
// message says it, the timeline holds the rest; the group it was for is its owner
function teamQuestion(thread: Node, me: string, reviewer: boolean): ReviewNote {
  const asked = sentPoint(thread, me, reviewer);
  const first = messagesOf(thread).at(0);
  const author = text(thread.author);
  return {
    id: text(thread["@path"]), kind: "teamQuestion", text: first ? text(first.text) : "", author,
    created: first ? createdAt(first) : createdAt(thread), mine: author === me,
    subjects: Array.isArray(thread.subjects) ? thread.subjects.map(uuidOf).filter(Boolean) : [],
    question: text(thread.question) || undefined, replies: [], group: text(thread.owner) || undefined,
    resolvedBy: text(thread.resolvedBy) || undefined, sent: asked.sent, timeline: asked.entries,
    ...conversationState(thread, asked.entries, me),
  };
}

// PRETOTYPE. Where a conversation with the study team stands for its reader: unread, waiting on the reviewers when the
// team spoke last, and when the team's author last read it
function conversationState(thread: Node, entries: TimelineEntry[], me: string, team?: string) {
  const said = entries.filter(entry => !entry.held && !entry.internal);
  return { threadPath: text(thread["@path"]), unread: isUnread(thread, entries, me),
    waitingOnUs: text(thread.state) !== "resolved" && said.at(-1)?.side === "team",
    seenByTeam: team ? readsOf(thread).get(team) : undefined };
}

function severityOf(node: Node): string | undefined {
  const tags = Array.isArray(node.tags) ? node.tags.map(String) : [];
  return tags.find(tag => (SEVERITIES as readonly string[]).includes(tag));
}

function natureOf(node: Node): Nature | undefined {
  const tags = Array.isArray(node.tags) ? node.tags.map(String) : [];
  return NATURES.find(nature => tags.includes(nature));
}

// PRETOTYPE: the nature an issue has when its reviewer did not say: a question for the groups consulting for the
// approving ones, a required change for those approving
export function defaultNature(consulting: boolean): Nature {
  return consulting ? "question" : "required-change";
}

// PRETOTYPE: every issue with its nature, its group's default where its reviewer did not say
export function withNatures(data: ReviewData, consultingGroups: Set<string>): ReviewData {
  return { ...data, notes: data.notes.map(note => (note.kind === "issue" || note.kind === "otherIssue") && !note.nature
    ? { ...note, nature: defaultNature(consultingGroups.has(note.group ?? "")) } : note) };
}

// A risk a reviewer group weighs, under the group's approval: the schema parts it draws on, relative to the schema
export interface Topic {
  path: string;
  label: string;
  description?: string;
  // PRETOTYPE: the section of the approval's letter template that issues under it go in
  letterSection?: string;
  // PRETOTYPE: the standard questions the board agreed for it
  standards?: StandardQuestion[];
  approval: string;
  sources: string[];
}

function comment(node: Node, kind: NoteKind, me: string, topic?: Node, topics?: Map<string, Topic>): ReviewNote {
  const author = text(node.author);
  const topicPath = topic ? text(topic["@path"]) : text(node.topic);
  return {
    id: text(node["@path"]),
    kind,
    text: text(node.text),
    author,
    created: createdAt(node),
    mine: author === me,
    subjects: Array.isArray(node.subjects) ? node.subjects.map(uuidOf).filter(Boolean) : [],
    passage: passageOf(node),
    replies: replies(node, me),
    severity: severityOf(node),
    nature: natureOf(node),
    topic: (topic ? text(topic.text) : topics?.get(topicPath)?.label ?? "") || undefined,
    topicPath: topicPath || undefined,
    suggestion: text(node.suggestion) || undefined,
    resolvedBy: text(node.resolvedBy) || undefined,
    from: text(node.from) || undefined,
    citation: text(node.citation) || undefined,
    standard: text(node.standard) || undefined,
    change: changeOf(node),
    teamStatus: text(node.teamStatus) || undefined,
    teamAnswer: text(childrenOf(node, "sub:Reply").find(reply => reply["@name"] === TEAM_ANSWER)?.text) || undefined,
    asked: text(node.askedAt) || undefined,
    leftOutBy: text(node.leftOutBy) || undefined,
    editedAt: text(node.editedAt) || undefined,
  };
}

function changeOf(node: Node): IssueChange | undefined {
  const by = text(node.changedBy);
  if (!by) {
    return undefined;
  }
  const before = Array.isArray(node.tagsBefore) ? node.tagsBefore.map(String) : [];
  return { by, at: text(node.changedAt), textBefore: text(node.textBefore),
    severityBefore: before.find(tag => (SEVERITIES as readonly string[]).includes(tag)),
    natureBefore: NATURES.find(nature => before.includes(nature)) };
}

// PRETOTYPE: `group`, the reader's reviewer group, whose reviews are read as one: its members' issues are the group's,
// any of them sends its letter, and what was decided is the group's; `asTeam`, read by the study team, who see what the
// reviewers sent them and what they hold themselves, rather than what the reviewers hold
export function parseReview(submission: Node, schema: string, me: string, topics?: Map<string, Topic>,
  group?: string, asTeam = false): ReviewData {
  const answers = new Map<string, ReviewedAnswer>();
  const documents = new Map<string, ReviewedDocument>();
  const partOf = new Map<string, string>();
  const notes: ReviewNote[] = [];
  // The AI pre-review comments this reviewer made into issues or dismissed, which they no longer need to see
  // How each settled one was: the issue made of it, by path, or "dismissed"
  const settled = new Map<string, string>();
  // The issues made of each note, by the note's path, whoever's review they are in, with who raised each
  const raised = new Map<string, { id: string; author: string }[]>();
  let aiSummary: string | undefined;
  const assessments = new Map<string, string>();
  let considered = new Set<string>();
  let decided: Decided | undefined;
  const letters: Letter[] = [];
  let letterRemarks: string | undefined;
  let withChair: string | undefined;
  let recommends: ReviewData["recommends"];
  let returned: ReviewData["returned"];
  const sentPoints = new Map<string, SentPoint>();
  for (const node of Object.values(submission).filter(isNode)) {
    const type = node["sling:resourceType"];
    if (type === "sub/Answer") {
      const question = relative(pathOf(node.question), schema);
      const values = answerValues(node);
      const uuid = text(node["jcr:uuid"]);
      answers.set(question, { path: text(node["@path"]), uuid, values });
      partOf.set(uuid, question);
      const extraction = childrenOf(node, "sub:Extraction").at(-1);
      if (extraction) {
        notes.push({
          id: text(extraction["@path"]), kind: "evidence", text: text(extraction.reasoning), author: "iap-assistant",
          created: createdAt(extraction), mine: false, subjects: [ uuid ], passage: passageOf(extraction),
          replies: [], question, extracted: text(extraction.extractedAnswer),
          reasoning: text(extraction.reasoning), confidence: typeof extraction.confidence === "number"
            ? extraction.confidence : undefined,
          distance: typeof extraction.percentageDistance === "number" ? extraction.percentageDistance : undefined,
          dismissed: Array.isArray(extraction.dismissedBy) && extraction.dismissedBy.includes(me),
        });
      }
    } else if (type === "sub/Document") {
      const requirement = relative(pathOf(node.fulfills), schema);
      // PRETOTYPE: each version, a note quoting an older one being about the document all the same
      const versions = childrenOf(node, "sub:DocumentVersion").flatMap((one, index) => isNode(one.file) ? [ {
        uuid: text(one["jcr:uuid"]), number: index + 1, created: createdAt(one),
        url: `${text(one.file["@path"])}/uploadedFile`,
        approvals: Object.values(one).filter(isNode).filter(child => text(child.validUntil))
          .map(child => ({ requirement: text(child.requirement), approvedAt: text(child.approvedAt),
            validUntil: text(child.validUntil) })) } ] : []);
      const latest = versions.at(-1);
      if (latest) {
        const uuid = text(node["jcr:uuid"]);
        documents.set(requirement, { uuid, version: latest.uuid, title: text(node.title), url: latest.url, versions });
        partOf.set(uuid, requirement);
        versions.forEach(one => partOf.set(one.uuid, requirement));
      }
    } else if (type === "sub/Screening") {
      for (const assessment of childrenOf(node, "sub:Assessment")) {
        const topic = isNode(assessment.topic) ? assessment.topic : undefined;
        if (topic && text(assessment.summary)) {
          assessments.set(text(topic["@path"]), text(assessment.summary));
        }
        const comments = childrenOf(assessment, "sub:Comment");
        comments.filter(one => Array.isArray(one.dismissedBy) && one.dismissedBy.includes(me))
          .forEach(one => settled.set(text(one["@path"]), "dismissed"));
        notes.push(...comments.map(one => {
          const note = comment(one, "aiIssue", me, topic);
          const response = note.replies.find(reply => reply.path.endsWith("/response"));
          return { ...note, replies: note.replies.filter(reply => reply !== response), teamResponse: response?.text };
        }));
      }
      aiSummary = text(node.summary) || undefined;
    } else if (type === "sub/Review") {
      if (node.reviewer === me && Array.isArray(node.considered)) {
        considered = new Set(node.considered.map(String));
      }
      // What the reviewer wrote with a decision is their letter, not an issue
      const comments = childrenOf(node, "sub:Comment").filter(one => !text(one.decision));
      const ours = node.reviewer === me || (group !== undefined && text(node.group) === group);
      if (node.reviewer === me) {
        letterRemarks = text(node.letterRemarks) || letterRemarks;
      }
      if (ours) {
        const tags = Array.isArray(node.tags) ? node.tags.map(String) : [];
        if (tags.includes("chair-review")) {
          withChair = text(node.decidedAt) || text(node["jcr:lastModified"]);
          recommends = text(node.recommends) === "approved" ? "approved" : "changes-requested";
        }
        if (text(node.returnedAt) && tags.includes("in-progress")) {
          returned = { by: text(node.chairNoteBy), at: text(node.returnedAt), note: text(node.chairNote) || undefined };
        }
        const outcome = (Array.isArray(node.tags) ? node.tags.map(String) : []).find(tag => DECISIONS.includes(tag));
        const at = text(node.decidedAt) || text(node["jcr:lastModified"]);
        if (outcome && (!decided || Date.parse(at) > Date.parse(decided.at))) {
          decided = { outcome, at };
        }
        letters.push(...childrenOf(node, "sub:Comment").filter(one => text(one.decision))
          .map(one => ({ outcome: text(one.decision), at: createdAt(one), text: text(one.text) })));
      }
      comments.filter(one => one.author === me && text(one.from))
        .forEach(one => settled.set(text(one.from), text(one["@path"])));
      comments.filter(one => text(one.from))
        .forEach(one => raised.set(text(one.from), [ ...raised.get(text(one.from)) ?? [],
          { id: text(one["@path"]), author: text(one.author) } ]));
      const raisedFor = text(node.group) || undefined;
      notes.push(...comments.map(one => ({ ...comment(one, one.author === me || ours ? "issue" : "otherIssue", me,
        undefined, topics), group: raisedFor })));
    } else if (type === "sub/Conversations") {
      // PRETOTYPE: the reviewers' conversations are comments; one with the study team is what became of a point
      for (const lane of childrenOf(node, "sub:Lane")) {
        for (const thread of childrenOf(lane, "sub:Thread")) {
          if (text(lane.audience) === "team" && text(thread.raisedBy) === "team") {
            notes.push(teamQuestion(thread, asTeam ? text(submission.createdBy) : me, !asTeam));
          } else if (text(lane.audience) === "team") {
            sentPoints.set(text(thread.origin), sentPoint(thread, me, !asTeam));
          } else {
            notes.push(conversation(thread, lane, me));
          }
        }
      }
    } else if (type === "sub/Discussion") {
      // PRETOTYPE: every reviewer's comments, each kept to its readers by whoever shows them
      notes.push(...childrenOf(node, "sub:Comment").map(one => ({ ...comment(one, "comment", me),
        visibility: visibilityOf(one), group: text(one.group) || undefined })));
    }
  }
  // Only the AI's comments are set aside once settled; a shared comment made into an issue stays. Each says which
  // issues were made of it.
  const withRaised = (note: ReviewNote): ReviewNote => raised.has(note.id)
    ? { ...note, raisedAs: raised.get(note.id), raisedByMe: raised.get(note.id)?.some(one => one.author === me) }
    : note;
  // A point sent to the study team says when, and what the team answered since
  const withSentPoint = (note: ReviewNote): ReviewNote => {
    const sentAs = (note.kind === "issue" || note.kind === "otherIssue") ? sentPoints.get(note.id) : undefined;
    if (!sentAs) {
      return note;
    }
    // The reviewers' replies among themselves join the conversation with the team, in the order they were written
    const internal: TimelineEntry[] = note.replies.filter(reply => !reply.reword).map(reply => ({ path: reply.path,
      text: reply.text, author: reply.author, created: reply.created, internal: true, side: "reviewers",
      mine: reply.mine === true }));
    const timeline = [ ...sentAs.entries, ...internal ]
      .sort((one, other) => Date.parse(one.created) - Date.parse(other.created));
    return { ...note, ...conversationState(sentAs.thread, timeline, me, text(submission.createdBy) || undefined),
      sent: sentAs.sent, asked: sentAs.asked ? sentAs.sent : note.asked,
      teamAnswer: sentAs.answer, teamStatus: sentAs.status, replies: [ ...note.replies, ...sentAs.followUps ],
      timeline };
  };
  notes.splice(0, notes.length, ...notes.map(withSentPoint));
  const isSettled = (note: ReviewNote) => note.kind === "aiIssue" && settled.has(note.id);
  const settledAi = notes.filter(isSettled).map(note => withRaised({ ...note, settled: settled.get(note.id) }));
  const shown = notes.filter(note => !isSettled(note)).map(withRaised);
  return { answers, documents, notes: shown, settledAi, partOf, aiSummary,
    assessments, considered, decided, letters: letters.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
    letterRemarks, withChair, recommends, returned };
}

// The risks each approval lists, by path
export function parseTopics(approvals: Node[], schema: string): Map<string, Topic> {
  const topics = new Map<string, Topic>();
  for (const approval of approvals) {
    for (const [ name, topic ] of Object.entries(approval)) {
      if (!isNode(topic) || topic["jcr:primaryType"] !== "sch:Topic") {
        continue;
      }
      const path = text(topic["@path"]) || `${text(approval["@path"])}/${name}`;
      topics.set(path, { path, label: text(topic.text), description: text(topic.description) || undefined,
        letterSection: text(topic.letterSection) || undefined,
        standards: Object.values(topic).filter(isNode)
          .filter(entry => entry["sling:resourceType"] === "sch/StandardQuestion")
          .map(entry => ({ path: text(entry["@path"]), text: text(entry.text),
            citation: text(entry.citation) || undefined,
            nature: NATURES.find(one => one === entry.nature) ?? "required-change",
            severity: text(entry.severity) || undefined })),
        approval: text(approval["@name"]),
        sources: (Array.isArray(topic.sources) ? topic.sources : []).map(source => relative(pathOf(source), schema)) });
    }
  }
  return topics;
}

// Which reviewer groups each question and document matters to, from the risks each approval lists
export function parseGroups(approvals: Node[], schema: string): Map<string, ReviewGroup[]> {
  const groups = new Map<string, ReviewGroup[]>();
  for (const approval of approvals) {
    const group: ReviewGroup = { name: text(approval["@name"]), label: text(approval.label),
      group: text(approval.approverGroup) };
    for (const topic of Object.values(approval).filter(isNode)) {
      const sources = Array.isArray(topic.sources) ? topic.sources : [];
      for (const source of sources) {
        const part = relative(pathOf(source), schema);
        const known = groups.get(part) ?? [];
        if (!known.some(one => one.name === group.name)) {
          groups.set(part, [ ...known, group ]);
        }
      }
    }
  }
  return groups;
}

// The reviewer groups a requirement concerns: those any of its questions, or the document, matters to
export function groupsConcerning(requirement: Requirement,
  groups: Map<string, ReviewGroup[]>): ReviewGroup[] | undefined {
  const paths = (items: FormItem[]): string[] => items.flatMap(item => (isQuestion(item) ? [ item.path ]
    : paths(item.items)));
  const parts = isFormRequirement(requirement) ? paths(requirement.items) : [ requirement.name ];
  const found = new Map<string, ReviewGroup>();
  parts.forEach(part => groups.get(part)?.forEach(group => found.set(group.name, group)));
  return found.size > 0 ? [ ...found.values() ] : undefined;
}

// Whether a question or document is the reviewer's to look at: one of their groups' risks draws on it. What every
// reviewer reads, such as the title or the PI, the schema says apart, as a requirement for everyone.
export function isMine(part: string, groups: Map<string, ReviewGroup[]>, myGroups: string[]): boolean {
  return groups.get(part)?.some(one => myGroups.includes(one.group)) ?? false;
}

// The notes about an answer or document, whether they point at it or quote it
export function notesAbout(notes: ReviewNote[], uuids: string[]): ReviewNote[] {
  return notes.filter(note => note.subjects.some(subject => uuids.includes(subject))
    || (note.passage?.source !== undefined && uuids.includes(note.passage.source)));
}

// A short label for reviewer groups on a chip
// An issue for the study team written from an AI pre-review note: about the same answers and documents, on the
// same passage, as the reviewer worded it
export function issueFrom(note: ReviewNote, text: string, severity?: string, topic?: string, nature?: Nature,
  citation?: string): Record<string, string | string[]> {
  const passage = note.passage;
  return {
    // A private comment gives way to the issue made of it, so the issue does not point back at it
    kind: "issue", text, ...isPrivate(note) ? {} : { from: note.id }, subjects: note.subjects,
    ...severity ? { severity } : {},
    // The type the reviewer chose; what the AI said is a suggestion stays one unless they chose
    ...nature ? { nature } : note.kind === "aiIssue" && note.nature === "suggestion" ? { nature: "suggestion" } : {},
    ...topic ? { topic } : {},
    // PRETOTYPE: the policy it rests on, as the reviewer put it or as the AI said, and the standard question behind it
    ...(citation ?? note.citation) ? { citation: citation ?? note.citation ?? "" } : {},
    ...note.standard ? { standard: note.standard } : {},
    ...passage ? {
      quote: passage.quote,
      ...passage.source ? { source: passage.source } : {},
      ...passage.prefix ? { prefix: passage.prefix } : {},
      ...passage.suffix ? { suffix: passage.suffix } : {},
      ...passage.page !== undefined ? { page: String(passage.page) } : {},
    } : {},
  };
}

// PRETOTYPE: what a note is marked in: its kind's colour, but a private comment's own grey, so what only the reader
// reads stands apart from what others read
export function markOf(note: Pick<ReviewNote, "kind" | "visibility">): PassageKind {
  return isPrivate(note) ? "privateComment" : kindInfo(note.kind).mark;
}

// PRETOTYPE: the words an issue goes into its group's letter with: the latest wording a colleague suggested, unless its
// author changed it since; and that suggestion, by path
// PRETOTYPE: a point the study team answered, which waits on its reviewers to resolve it or follow it up
export const isAnswered = (issue: ReviewNote) => issue.kind === "issue" && Boolean(issue.sent) && !issue.done
  && (Boolean(issue.teamAnswer) || Boolean(issue.teamStatus));

// PRETOTYPE: what the group last asked of a point after the study team answered it, with the answer it follows
export function followUpOf(issue: ReviewNote): { text: string; response?: string } | undefined {
  const reply = issue.replies.filter(one => one.followUp).at(-1);
  return reply && { text: reply.text, response: reply.response };
}

export function wordingOf(issue: ReviewNote): { text: string; reword?: string } {
  const since = Date.parse(issue.editedAt ?? issue.created);
  const reword = issue.replies.filter(reply => reply.reword && !(Date.parse(reply.created) < since))
    .toSorted((one, other) => Date.parse(one.created) - Date.parse(other.created)).at(-1);
  return reword ? { text: reword.text, reword: reword.path } : { text: issue.text };
}

// PRETOTYPE: a comment only its writer reads
export function isPrivate(note: Pick<ReviewNote, "kind" | "visibility">): boolean {
  return note.kind === "comment" && (note.visibility?.level ?? "private") === "private";
}

export function groupShortName(label: string): string {
  return ({ "Research ethics": "REB", "Digital review": "Digital", "Department head": "Dept. head",
    "Research quality": "RQI", "Princess Margaret data": "CRDAC" } as Record<string, string>)[label] ?? label;
}

// Makes an issue of a note: of an AI comment, which it settles; of a shared comment, which stays and says so; or
// of a private comment, which it replaces
export async function raiseAsIssue(write: (fields: Record<string, string | string[]>) => Promise<void>,
  note: ReviewNote, text: string, severity?: string, topic?: string, nature?: Nature, citation?: string)
  : Promise<void> {
  await write(issueFrom(note, text, severity, topic, nature, citation));
  if (isPrivate(note)) {
    await write({ remove: note.id });
  }
}

// PRETOTYPE. Whether each note is done with, for the reader: an AI comment or a contradiction they dismissed, an AI
// comment they made into an issue, which then addresses it, as does a contradiction or a shared comment anyone made
// into one, and anything marked resolved. The AI comments they settled come back among the notes, done, to be shown
// when asked.
// PRETOTYPE. The reader's issues as of their last letter asking for changes, which went with it, and the questions
// they asked, marked so they stay as the study team read them
export function withSent(data: ReviewData): ReviewData {
  const sentAt = data.letters.filter(letter => letter.outcome === "changes-requested").at(-1)?.at;
  return { ...data, notes: data.notes.map(note => (note.sent ? note : note.kind === "issue" && !note.leftOutBy && sentAt
    && Date.parse(note.created) <= Date.parse(sentAt) ? { ...note, sent: sentAt }
    : note.asked && !note.sent ? { ...note, sent: note.asked } : note)) };
}

export function withDone(data: ReviewData): ReviewData {
  const done = (note: ReviewNote): ReviewNote["done"] => {
    if (note.kind === "aiIssue") {
      return note.settled === undefined ? undefined : note.settled === "dismissed" ? "dismissed" : "addressed";
    }
    if (note.dismissed) {
      return "dismissed";
    }
    if ((note.kind === "contradiction" || note.kind === "comment") && (note.raisedAs?.length ?? 0) > 0) {
      return "addressed";
    }
    return note.resolvedBy ? "resolved" : undefined;
  };
  // An issue says what kind of note it was made of, as that note now shows
  const all = [ ...data.notes, ...data.settledAi ];
  const kinds = new Map(all.map(note => [ note.id, note.kind ]));
  // An AI comment still open says which issues its answers already have, made of something else, as of a
  // contradiction saying the same
  const answers = new Set([ ...data.answers.values() ].map(answer => answer.uuid));
  const issues = all.filter(note => note.kind === "issue" || note.kind === "otherIssue");
  const issuesOn = (note: ReviewNote) => {
    const on = note.subjects.filter(subject => answers.has(subject));
    const found = issues.filter(issue => issue.from !== note.id && issue.subjects.some(one => on.includes(one)))
      .map(issue => ({ id: issue.id, author: issue.author }));
    return found.length > 0 ? found : undefined;
  };
  return { ...data, notes: all.map(note => {
    const isDone = done(note);
    return { ...note, done: isDone, fromKind: note.from ? kinds.get(note.from) : undefined,
      issuesOnAnswer: note.kind === "aiIssue" && !isDone ? issuesOn(note) : undefined };
  }) };
}

// PRETOTYPE. The copy of the submission kept when one of the reader's groups last sent it back for changes, by the
// path of its version: the latest decided of their groups' reviews that names one; failing that, the latest kept
// for any group, what changed since the submission was last sent back being worth reading all the same.
export function sentBackCopy(submission: Node, myGroups: string[]): { path: string; at: string } | undefined {
  const reviews = childrenOf(submission, "sub:Review").filter(review => text(review.sentBackCopy))
    .sort((a, b) => Date.parse(text(b.decidedAt)) - Date.parse(text(a.decidedAt)));
  const latest = reviews.find(review => myGroups.includes(text(review.group))) ?? reviews.at(0);
  return latest ? { path: text(latest.sentBackCopy), at: text(latest.decidedAt) } : undefined;
}

// PRETOTYPE. Whether an answer is not what it was, the order of several values aside; every change to an answer
// counts, minor changes being a document's alone
export function isChanged(was: string[], now: string[]): boolean {
  const normal = (values: string[]) => [ ...values ].map(value => value.trim()).sort().join("\n");
  return normal(was) !== normal(now);
}

// PRETOTYPE. The questions whose answers changed since the copy, by path
export function changedAnswers(data: ReviewData): Set<string> {
  const before = data.before;
  if (!before) {
    return new Set();
  }
  const paths = new Set([ ...before.keys(), ...data.answers.keys() ]);
  return new Set([ ...paths ].filter(path => isChanged(before.get(path) ?? [], data.answers.get(path)?.values ?? [])));
}

// PRETOTYPE. What was written before the submission was last sent back says when an answer it is about changed since;
// linked answers and contradictions are read against the answers as they are, so they say nothing of it
export function withAnswerChanges(data: ReviewData, sentBackAt: string | undefined): ReviewData {
  const changed = changedAnswers(data);
  if (changed.size === 0 || !sentBackAt) {
    return data;
  }
  const at = Date.parse(sentBackAt);
  return { ...data, notes: data.notes.map(note => note.kind !== "evidence" && note.kind !== "contradiction"
    && Date.parse(note.created) <= at
    && note.subjects.some(subject => changed.has(data.partOf.get(subject) ?? "")) ? { ...note, answerChanged: true }
    : note) };
}

// PRETOTYPE. Each answer in a copy of the submission, by its question's path relative to the schema version
export function answersIn(copy: Node, schema: string): Map<string, string[]> {
  return new Map(childrenOf(copy, "sub:Answer").map(answer => [ relative(pathOf(answer.question), schema),
    answerValues(answer) ]));
}

// PRETOTYPE. What a document is compared with on the review screen: the version it had in the copy kept when the
// reader's group sent the submission back, or else the one before the latest; nothing when that is the latest.
export function comparisonFor(document: ReviewedDocument, copy: Node | undefined)
  : { url: string; label: string; current: string } | undefined {
  const inCopy = copy && childrenOf(copy, "sub:Document").find(one => text(one["jcr:uuid"]) === document.uuid);
  const then = inCopy ? text(childrenOf(inCopy, "sub:DocumentVersion").at(-1)?.["jcr:uuid"]) : undefined;
  const older = then !== undefined ? document.versions.find(one => one.uuid === then)
    : document.versions.at(-2);
  const latest = document.versions.at(-1);
  if (!older || !latest || older.uuid === document.version) {
    return undefined;
  }
  return { url: older.url, label: `Version of ${shortDate(older.created)}`,
    current: `Version of ${shortDate(latest.created)}` };
}

// PRETOTYPE. The versions of a submission kept as reviewer groups sent it back, oldest first: the copy, by the path of
// its version, when it was sent back, and by which group
export function keptVersions(submission: Node): { path: string; at: string; group: string }[] {
  const reviews = childrenOf(submission, "sub:Review").filter(review => text(review.sentBackCopy));
  const byPath = new Map(reviews.map(review => [ text(review.sentBackCopy),
    { path: text(review.sentBackCopy), at: text(review.decidedAt), group: text(review.group) } ]));
  return [ ...byPath.values() ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// PRETOTYPE. The review data as of a version kept when the submission was sent back: its answers, the version each
// document had then, and the notes and replies written by then; no changes to show, being the older of the two
export function asOfVersion(data: ReviewData, copy: Node, schema: string, at: string): ReviewData {
  const answers = answersIn(copy, schema);
  const until = Date.parse(at);
  const documents = new Map([ ...data.documents ].map(([ name, document ]) => {
    const inCopy = childrenOf(copy, "sub:Document").find(one => text(one["jcr:uuid"]) === document.uuid);
    const then = inCopy ? text(childrenOf(inCopy, "sub:DocumentVersion").at(-1)?.["jcr:uuid"]) : undefined;
    const index = document.versions.findIndex(one => one.uuid === then);
    return [ name, index < 0 ? document : { ...document, version: document.versions[index].uuid,
      url: document.versions[index].url, versions: document.versions.slice(0, index + 1) } ];
  }));
  const byThen = <T extends { created: string }>(all: T[]) => all.filter(one => Date.parse(one.created) <= until);
  return { ...data, documents, before: undefined, changesShown: false,
    answers: new Map([ ...data.answers ].map(([ path, answer ]) => [ path,
      { ...answer, values: answers.get(path) ?? [] } ])),
    notes: byThen(data.notes).map(note => ({ ...note, replies: byThen(note.replies), answerChanged: false })) };
}

// PRETOTYPE. A day as versions and rounds are named: "Nov 22", with the year when it is not this one
export function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric",
    ...date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" } });
}

// PRETOTYPE. When the study team last sent the submission back into review, answering a group that asked for
// changes: the latest end of their tasks answering the reviewers
export function resubmittedAt(submission: Node): string | undefined {
  // PRETOTYPE: as the seed dates a study's past, its tasks having ended as they were done
  if (text(submission.resubmittedAt)) {
    return text(submission.resubmittedAt);
  }
  const instances = isNode(submission["wf:instances"]) ? Object.values(submission["wf:instances"]).filter(isNode) : [];
  return instances.flatMap(instance => Object.values(instance).filter(isNode))
    .filter(task => task["jcr:primaryType"] === "wf:TaskInstance" && task.status === "completed"
      && /(^r|R)espond$/.test(text(task.taskDefinitionId)))
    .map(task => text(task.endTime)).filter(Boolean)
    .sort((a, b) => Date.parse(b) - Date.parse(a)).at(0);
}

// PRETOTYPE. The changes of a comparison that fall in a passage quoted from the older version: those whose removed
// text the quote holds, with words around it as well when that text is short; or, for text only added, those with
// words just before or after them, in either version, that the quote holds, as an addition after a sentence has
// words before it only in the newer. Words are compared without case or punctuation.
export function changesInPassage(quote: string, changes: RevisionChange[]): RevisionChange[] {
  const words = (value: string) => value.replace(/…/g, " ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const passage = ` ${words(quote)} `;
  const holds = (value: string) => value !== "" && passage.includes(` ${value} `);
  const edge = (value: string, from: "start" | "end") => {
    const each = words(value).split(" ").filter(Boolean);
    return (from === "end" ? each.slice(-3) : each.slice(0, 3)).join(" ");
  };
  return changes.filter(change => {
    const removed = words(change.removed);
    const around = [ change.context.older, change.context.newer ]
      .some(({ before, after }) => holds(edge(before, "end")) || holds(edge(after, "start")));
    return removed === "" ? around : holds(removed) && (removed.length >= 15 || around);
  });
}
