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

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import DifferenceOutlined from "@mui/icons-material/DifferenceOutlined";
import ErrorOutlineOutlined from "@mui/icons-material/ErrorOutlineOutlined";
import SendOutlined from "@mui/icons-material/SendOutlined";
import {
  Box, Button, FormControlLabel, IconButton, Link, Paper, Stack, Switch, Tooltip, Typography, useMediaQuery,
  useTheme,
} from "@mui/material";

import type { Mark } from "@iap/documents-pdf-viewer/marksModel";
import PdfViewer from "@iap/documents-pdf-viewer/PdfViewer";
import {
  GuidedTour, TOUR_AGAIN, TourButton, useTour, type TourStep,
} from "@iap/frontend-commons/components/GuidedTour";
import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import StepProgress from "@iap/frontend-commons/components/StepProgress";
import { usePublishedPageContext } from "@iap/frontend-commons/pageContext";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { type SerializedNode, childrenOfType, isNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import type { Enqueue } from "@iap/frontend-commons/useWorkQueue";
import { sendEvent } from "@iap/frontend-commons/workflowEvents";
import TagChip from "@iap/tags/TagChip";

import AiCheckPanel, { type AiCheck } from "./AiCheck";
import { AiNoteCard, AiNoteDetails } from "./AiNotes";
import { AnswerMarksContext, type AnswerMarks } from "./AnswerMarks";
import { FormItems } from "./FormItems";
import PartNavigation from "./PartNavigation";
import { answersDue, isAnswered, progressOf, reviewsOf, studyOf, type ProgressIssue } from "./progressModel";
import { AskedByProvider, TeamAskContext } from "./review/AskedBy";
import { ContentsList, ContentsSelect, PACKAGE, PartTitle, SUBMISSION_FORM, useFormPart, withSubmissionForm }
  from "./review/contents";
import { GroupChips, QuestionNotes } from "./review/FormReview";
import { LetterHeader } from "./review/LetterMode";
import { NoteHeading } from "./review/NoteCard";
import { KindCount } from "./review/noteIcons";
import { usePersonName } from "./review/people";
import { pulseWhenThere } from "./review/pulse";
import { draftLetter } from "./review/rebLetter";
import { answersIn, groupsConcerning, kindInfo, parseGroups, parseReview, parseTopics, sentBackCopy, wordingOf,
  type ReviewNote } from "./review/reviewData";
import RowSplit from "./review/RowSplit";
import { PANEL_HEIGHT, PanelBody } from "./review/sidePanel";
import { withSources } from "./review/sources";
import { ContentsRail, FoldedContents, FoldedSide, FolderTabs, SidePanel, WorkspacePage }
  from "./review/workspace";
import SubmissionEditor from "./SubmissionEditor";
import {
  type Requirement,
  type SubmissionForm,
  isApprovalRequirement,
  isDocumentRequirement,
  isFormRequirement,
  isMultiple,
} from "./submissionForm";
import { submissionTitle } from "./submissionGrid";
import SubmissionProgress, { type Answering } from "./SubmissionProgress";
import { COMPLETE_EVENT } from "./taskModel";
import TeamLetter from "./TeamLetter";
import { changedCounts, firstPart, isIncomplete, partsOf, questionsIn } from "./teamModel";
import TeamQuestions, { TeamAskDialog } from "./TeamQuestions";

// The served form, read as a form. A missing list of requirements reads as empty, so that a malformed answer does
// not take the page down.
function asForm(node: Record<string, unknown>): SubmissionForm {
  const requirements = Array.isArray(node.requirements) ? node.requirements as Requirement[] : [];
  return { ...node, requirements } as SubmissionForm;
}

// How wide the review status beside the page starts, and how narrow it and the page may be made
const SIDE_WIDTH = 400;
// PRETOTYPE: how wide the REB's letter is beside the page, and how narrow it can get
const LETTER_WIDTH = 760;
const LETTER_LEAST = 420;
const SIDE_LEAST = 280;
// PRETOTYPE: what the AI does as it reads a protocol, and how long the demo takes over each, the mock writing what it
// reads at once
const READING_PHASES = [ "Parsing", "Digesting", "Extraction", "Validation" ] as const;
const PHASE_TIME = 6000;
const PAGE_LEAST = 376;

const isWidth = (value: unknown): value is number => typeof value === "number" && value > 0;
const isPart = (value: unknown): value is string | null => value === null || typeof value === "string";
const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const isShare = (value: unknown): value is number => typeof value === "number" && value > 0 && value < 1;
const isNames = (value: unknown): value is string[] => Array.isArray(value)
  && value.every(one => typeof one === "string");
const text = (value: unknown) => (typeof value === "string" ? value : "");

// The newest file of the document attached for a requirement, to show it; none until one is uploaded
function fileFor(submission: SerializedNode, requirement: Requirement): { url: string; title: string } | undefined {
  const document = childrenOfType(submission, "sub/Document").find(one => isNode(one.fulfills)
    && one.fulfills["@path"] === requirement.path);
  const file = document && childrenOfType(document, "sub/DocumentVersion").at(-1)?.file;
  return document && isNode(file) && isNode(file.uploadedFile)
    ? { url: `${text(file["@path"])}/uploadedFile`, title: text(document.title) } : undefined;
}

// A document, filling the rest of the part's height on a wide screen, the AI's passages marked in it and listed in the
// column given, each with what the AI noted
function DocumentShown({ file, notes, selected, onSelect, listContainer, stacked = false, details }: {
  file: { url: string; title: string };
  notes: ReviewNote[];
  selected?: string;
  onSelect: (id: string) => void;
  listContainer?: HTMLElement | null;
  // PRETOTYPE: listed over the pages, one at a time, as beside the reviewers' letter
  stacked?: boolean;
  details: (note: ReviewNote) => ReactNode;
}) {
  const [ place, setPlace ] = useState<HTMLElement | null>(null);
  const marks: Mark[] = useMemo(() => notes.map(note => ({ id: note.id, kind: kindInfo(note.kind).mark,
    quote: note.passage?.quote ?? "", page: note.passage?.page })), [ notes ]);
  return (
    <>
      <Box ref={setPlace} sx={{ height: { xs: "75vh", md: "auto" }, flex: { md: 1 }, minHeight: { xs: 420, md: 0 },
        mt: 2 }} />
      <PdfViewer url={file.url} title={file.title} marks={marks} container={place} plain onClose={() => undefined}
        markName={{ one: "AI linked answer", many: "AI linked answers" }}
        selectedMarkId={selected} onSelectMark={onSelect}
        page={notes.find(note => note.id === selected)?.passage?.page}
        listContainer={stacked ? undefined : listContainer} stackMarks={stacked}
        markHeading={mark => {
          const note = notes.find(one => one.id === mark.id);
          return note && <NoteHeading note={note} />;
        }}
        renderMarkDetails={mark => {
          const note = notes.find(one => one.id === mark.id);
          return note && <Box sx={{ px: 1.5, pb: 1 }}>{details(note)}</Box>;
        }} />
    </>
  );
}

// PRETOTYPE: how many notes of each kind a part has, on each kind's tint, as the reviewers' contents count them
function NoteCounts({ notes }: { notes: ReviewNote[] }) {
  const counts = AI_KINDS.map(([ kind, one, many ]) => ({ kind, count: notes.filter(note => note.kind === kind).length,
    one, many })).filter(({ count }) => count > 0);
  return counts.length > 0 && (
    <Tooltip placement="right" disableInteractive
      title={counts.map(({ count, one, many }) => `${count} ${count === 1 ? one : many}`).join(", ")}>
      <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
        {counts.map(({ kind, count }) => <KindCount key={kind} kind={kind} count={count} />)}
      </Box>
    </Tooltip>
  );
}
const AI_KINDS = [ [ "contradiction", "AI-found mismatch", "AI-found mismatches" ],
  [ "evidence", "AI linked answer", "AI linked answers" ] ] as const;

// The AI's notes first where it found the protocol saying otherwise
const byMismatchFirst = (a: ReviewNote, b: ReviewNote) => Number(b.kind === "contradiction")
  - Number(a.kind === "contradiction");

// PRETOTYPE. A submission as its study team works on it, laid out as its reviewers' screen is: who and what it is in
// the app bar, with its next step; its parts down the side, each saying what it still lacks and what changed since it
// was sent back; the part chosen in the middle, editable while the study is theirs to change; and, once sent, where it
// stands with each reviewer group beside it. A phone shows the submission or its progress, chosen above them.
export default function TeamScreen({ path, submission, reloads, queue, onChanged, tools, focus, check }: {
  path: string;
  submission: SerializedNode;
  // Bumped when the page reads the submission again, for the form to be read again with it
  reloads: number;
  queue: Enqueue;
  onChanged: () => void;
  // The study's next step, such as sending it, for the app bar
  // The study's next step, such as sending it, for the app bar; answering a group is done under its points instead
  tools?: ReactNode;
  // A part to open, as the question of an AI finding the team goes to fix
  focus?: { part: string; at: number };
  // PRETOTYPE: the AI's check just before a new submission is sent, beside the page
  check?: AiCheck;
}) {
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("md"));
  const doFetch = useAuthenticatedFetch();
  const { value: form, loadError, reload } = useNode(path, "form", asForm);
  const readFor = useRef(reloads);
  useEffect(() => {
    if (readFor.current !== reloads) {
      readFor.current = reloads;
      void reload();
    }
  }, [ reloads, reload ]);


  // The answers as the copy kept when the study was last sent back had them, to say what changed since
  const schema = isNode(submission.schemaVersion) ? text(submission.schemaVersion["@path"]) : "";
  const copy = useMemo(() => sentBackCopy(submission, []), [ submission ]);
  const [ before, setBefore ] = useState<{ path: string; answers: Map<string, string[]> }>();
  useEffect(() => {
    if (!copy) {
      return;
    }
    let cancelled = false;
    doFetch(`${copy.path}/jcr:frozenNode.deep.json`)
      .then(response => (response.ok ? response.json() as Promise<SerializedNode> : undefined))
      .then(node => {
        if (!cancelled && node) {
          setBefore({ path: copy.path, answers: answersIn(node, schema) });
        }
      })
      // A copy that cannot be read only leaves what changed unsaid
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ copy, doFetch, schema ]);
  // PRETOTYPE: the reviewer groups each question and document concerns, read from the approvals' risks, to name them
  // in the contents as the reviewers' do
  const [ approvalNodes, setApprovalNodes ] = useState<Record<string, unknown>[]>([]);
  const groups = useMemo(() => parseGroups(approvalNodes, schema), [ approvalNodes, schema ]);
  const approvalPaths = form ? form.requirements.filter(isApprovalRequirement).map(one => one.path).join("\n") : "";
  useEffect(() => {
    if (!approvalPaths) {
      return undefined;
    }
    let cancelled = false;
    void Promise.all(approvalPaths.split("\n").map(one => doFetch(`${one}.2.json`)
      .then(response => (response.ok ? response.json() as Promise<Record<string, unknown>> : {}))))
      .then(nodes => !cancelled && setApprovalNodes(nodes))
      // Groups that cannot be read only go unnamed
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ approvalPaths, doFetch ]);
  // PRETOTYPE: the REB's review, the group writing a Letter of Review: its issues, with the risks they are filed under,
  // what it decided and sent, and who signed it
  const rebNode = approvalNodes.find(one => text(one.letterTemplate));
  const rebGroup = text(rebNode?.approverGroup);
  const topics = useMemo(() => parseTopics(approvalNodes, schema), [ approvalNodes, schema ]);
  const rebData = useMemo(() => {
    const group = text(approvalNodes.find(one => text(one.letterTemplate))?.approverGroup);
    return group ? parseReview(submission, schema, "", topics, group, true) : undefined;
  }, [ submission, schema, topics, approvalNodes ]);
  const rebReview = childrenOfType(submission, "sub/Review").find(one => text(one.group) === rebGroup);
  const signer = usePersonName(text(rebReview?.reviewer));
  const [ inLetter, setInLetter ] = useState(false);
  const [ letterOpened, setLetterOpened ] = useState(false);
  const [ letterWidth, setLetterWidth ] = useStoredSetting("iap.team.letterWidth", LETTER_WIDTH, isWidth);
  const [ sendingLetter, setSendingLetter ] = useState(false);
  // PRETOTYPE: beside the letter, whether the page shows the AI's notes, as beside the reviewers' letter
  const [ letterNotes, setLetterNotes ] = useStoredSetting("iap.team.letterNotesShown", false, isFlag);
  // Esc closes the letter, as it closes the reviewers'
  useEffect(() => {
    if (!inLetter) {
      return undefined;
    }
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        setInLetter(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [ inLetter ]);
  const changed = useMemo(() => (form && before && before.path === copy?.path
    ? changedCounts(form, answersIn(submission, schema), before.answers) : new Map<string, number>()),
  [ form, before, copy, submission, schema ]);

  // PRETOTYPE: what the AI read in the protocol for the answers, as the reviewers are shown it: the passages it linked
  // answers to, and where the protocol says otherwise
  const ai = useMemo(() => {
    if (!form) {
      return undefined;
    }
    const questions = form.requirements.filter(isFormRequirement).flatMap(one => questionsIn(one.items));
    const read = parseReview(submission, schema, "", undefined, undefined, true);
    // PRETOTYPE: while the team can change the study, what the AI read for a question they have not answered is a
    // suggestion, for them to confirm, rather than a passage linked to an answer or one the protocol contradicts
    const unanswered = new Set(form.editable
      ? questions.filter(one => one.value.length === 0).map(one => one.path) : []);
    const suggested = read.notes.filter(note => note.kind === "evidence" && note.extracted && note.question
      && unanswered.has(note.question)).map(note => ({ ...note, suggested: true }));
    const others = read.notes.filter(note => !suggested.some(one => one.id === note.id));
    const linked = withSources({ ...read, notes: others }, questions);
    const data = { ...linked, notes: [ ...linked.notes, ...suggested ] };
    return { data, questions: new Map(questions.map(question => [ question.path, question ])),
      notes: data.notes.filter(note => note.kind === "evidence" || note.kind === "contradiction") };
  }, [ form, submission, schema ]);

  // PRETOTYPE: where the AI's reading of the protocol stands: asked for, read, stopped, or of a protocol the demo does
  // not know; while it reads, how far it has got, by the time since it started
  const readingStatus = text(submission.aiReadingStatus);
  const readingAt = Date.parse(text(submission.aiReadingAt)) || 0;
  const [ now, setNow ] = useState(() => Date.now());
  const readingFor = readingStatus === "done" && readingAt ? now - readingAt : Infinity;
  const reading = readingFor < READING_PHASES.length * PHASE_TIME;
  useEffect(() => {
    if (!reading) {
      return undefined;
    }
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [ reading ]);
  const [ askedToRead, setAskedToRead ] = useState(false);

  const [ stored, setStored ] = useStoredSetting<string | null>(`iap.team.part.${path}`, null, isPart);
  const [ progressOpen, setProgressOpen ] = useStoredSetting("iap.team.progressOpen", true, isFlag);
  const [ railOpen, setRailOpen ] = useStoredSetting("iap.team.railOpen", true, isFlag);
  const [ sideWidth, setSideWidth ] = useStoredSetting("iap.team.sideWidth", SIDE_WIDTH, isWidth);
  const [ workArea, setWorkArea ] = useState<HTMLElement | null>(null);
  // On a phone, the submission, the AI's notes or the review status; beside the page, the notes or the status
  const [ tab, setTab ] = useState<"submission" | "notes" | "progress" | "check">("submission");
  const [ sideTab, setSideTab ] = useState<"notes" | "progress" | "check">();
  // PRETOTYPE: a question of the form the team is asking the reviewers about, with the groups that ask it
  const [ askAbout, setAskAbout ] = useState<{ question: string; groups: { label: string; group: string }[] }>();
  // PRETOTYPE: a guided tour of the screen, one while the team fills the submission in, another once it is sent
  const draftTour = useTour("team-draft");
  const sentTour = useTour("team-sent");
  const tour = form?.editable ? draftTour : sentTour;
  // PRETOTYPE: asked to send, the AI's check shows beside the page, as React adjusts state to a prop
  const [ checkOpened, setCheckOpened ] = useState<number>();
  if (check?.opened !== checkOpened) {
    setCheckOpened(check?.opened);
    if (check?.opened) {
      setSideTab("check");
      setProgressOpen(true);
      setTab("check");
    }
  }
  // The AI's note chosen, its passage marked in the document, and where the document lists them, in the side panel
  const [ selectedNote, setSelectedNote ] = useState<string>();
  const [ notesSlot, setNotesSlot ] = useState<HTMLElement | null>(null);
  // PRETOTYPE: the note whose passage shows under the form, in its document, to check it against the answer there; and
  // the share of the height the form keeps, as beside the reviewers'
  const [ peek, setPeek ] = useState<string>();
  const [ splitAt, setSplitAt ] = useStoredSetting("iap.team.splitAt", 0.5, isShare);
  const [ pageColumn, setPageColumn ] = useState<HTMLElement | null>(null);
  // PRETOTYPE: the parts the team has opened, for the contents to warn of what is missing only where they have been,
  // as a paged form warns only of the pages left behind
  const [ visited, setVisited ] = useStoredSetting<string[]>(`iap.team.visited.${path}`, [], isNames);
  // PRETOTYPE: while groups wait on the team's answers, each is answered under its points, not by the app bar's step
  const due = useMemo(() => answersDue(submission), [ submission ]);
  const step = due ? undefined : tools;

  usePublishedPageContext({
    title: submissionTitle(submission),
    short: text(submission.identifier) || "Draft",
    details: text(submission.pi),
    badges: <><TagChip tags={submission.tags} category="lifecycle" /><TagChip tags={submission.tags} category="approval" /></>,
    // PRETOTYPE: the next step is under the page, with the way through it
    tools: <TourButton onClick={tour.start} />,
    workspace: true,
  });

  // PRETOTYPE: read whole, as the reviewers read it, the form of the Submission form being read as it scrolls
  const { formPart, setFormPart, hold: holdFormPart } = useFormPart([ stored, form?.editable, narrow ]);

  // A part asked for from outside opens, as React adjusts state to a prop
  const [ focused, setFocused ] = useState<number>();
  if (focus && focus.at !== focused) {
    setFocused(focus.at);
    setStored(focus.part);
    setTab("submission");
  }

  if (loadError) {
    return <LoadError title="What this request asks for could not be read" message={loadError} onRetry={reload} />;
  }
  if (!form) {
    return <LoadingOverlay open message="Loading the submission" />;
  }
  const editable = form.editable;
  // PRETOTYPE: the submission package is made from the submission for its review, not given by the team, so it is left
  // out while they work on it
  const parts = partsOf(form).filter(one => !(editable && one.name === PACKAGE));
  // PRETOTYPE: the forms listed as one, the Submission form, as the reviewers' contents list them. Read only, as while
  // in review, it is read whole, as they read it; while the team can change it, one form at a time
  const forms = parts.filter(isFormRequirement);
  const entries = withSubmissionForm(parts, forms);
  const isForm = (name?: string | null) => forms.some(one => one.name === name);
  const opened = stored === SUBMISSION_FORM ? (editable ? forms.find(isIncomplete) ?? forms[0] : undefined)?.name
    ?? SUBMISSION_FORM : parts.find(one => one.name === stored)?.name ?? firstPart(parts, editable);
  const chosen = !editable && (opened === SUBMISSION_FORM || isForm(opened)) ? SUBMISSION_FORM : opened;
  const part = parts.find(one => one.name === chosen);
  const whole = entries.find(one => one.name === SUBMISSION_FORM);
  // Going to a part: read whole, a form is scrolled to in the Submission form, unless what is in it is
  const go = (to: string, scroll = true) => {
    setTab("submission");
    if (editable && chosen && to !== chosen && !visited.includes(chosen)) {
      setVisited([ ...visited, chosen ]);
    }
    if (editable || !isForm(to)) {
      setStored(to);
      return;
    }
    setStored(SUBMISSION_FORM);
    setFormPart(to);
    holdFormPart();
    if (scroll) {
      setTimeout(() => document.getElementById(`form-part-${to}`)?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };
  // PRETOTYPE: while the team can change it, the parts one after another, in the order the contents list them, a form
  // at a time; each opened at its top
  const sequence = editable ? entries.flatMap(one => (one.name === SUBMISSION_FORM ? forms : [ one ])) : [];
  const at = sequence.findIndex(one => one.name === chosen);
  const goTo = (to: Requirement) => {
    go(to.name);
    if (narrow) {
      window.scrollTo({ top: 0 });
    } else {
      document.querySelector("[data-form-scroller]")?.scrollTo({ top: 0 });
    }
  };
  // PRETOTYPE: while the team can change the study, the AI's reading of its protocol: offered as the protocol's next
  // step once it is uploaded, and again once a newer version is; followed phase by phase wherever the team goes on to,
  // and stopped
  const protocol = parts.find(one => one.name === "protocol");
  const uploaded = Boolean(protocol && isDocumentRequirement(protocol) && protocol.attached.length > 0);
  const protocolDocument = protocol && childrenOfType(submission, "sub/Document").find(one => isNode(one.fulfills)
    && one.fulfills["@path"] === protocol.path);
  const protocolAt = Date.parse(text(protocolDocument && childrenOfType(protocolDocument, "sub/DocumentVersion")
    .at(-1)?.["jcr:created"])) || 0;
  const readUpToDate = readingStatus === "done" && readingAt >= protocolAt;
  const askReading = (fields: Record<string, string> = {}) => {
    setAskedToRead(true);
    void queue(() => sendEvent(doFetch, path, "aiReading", fields)).then(() => {
      setNow(Date.now());
      onChanged();
    }).finally(() => setAskedToRead(false));
  };
  const readOffered = editable && chosen === protocol?.name && uploaded && !reading && !askedToRead && !readUpToDate;
  const readingNow = editable && (reading || (askedToRead && readingStatus !== "done"));
  const phase = READING_PHASES[Math.min(READING_PHASES.length - 1, Math.max(0, Math.floor(readingFor / PHASE_TIME)))];
  // Whether the team left a part with something missing, which the contents then warn of; before, they only say it
  const leftLacking = (requirement: Requirement) => (requirement.name === SUBMISSION_FORM
    ? forms.some(leftLacking)
    : requirement.name !== chosen && visited.includes(requirement.name) && isIncomplete(requirement));
  const approvals = form.requirements.filter(isApprovalRequirement);
  const sent = Boolean(submission.submittedAt) && approvals.length > 0;

  // The document a passage is in, by its part's name
  const documentOf = (note: ReviewNote) => [ ...ai?.data.documents.entries() ?? [] ]
    .find(([ , document ]) => [ document.uuid, document.version, ...document.versions.map(one => one.uuid) ]
      .includes(note.passage?.source ?? ""))?.[0];
  // The AI's notes on a part: on a form, about its questions; on a document, the passages quoted from it
  // PRETOTYPE: while the AI reads, what it read is not shown yet
  const aiNotes = editable && reading ? [] : ai?.notes ?? [];
  const notesOn = (requirement: Requirement) => aiNotes.filter(note => (isDocumentRequirement(requirement)
    ? note.passage && documentOf(note) === requirement.name
    : note.question?.startsWith(`${requirement.name}/`))).sort(byMismatchFirst);
  const questionOf = (note: ReviewNote) => (note.question ? ai?.questions.get(note.question) : undefined);
  // PRETOTYPE: what the AI read for a question the team has not answered yet, while they can, to confirm: its values,
  // as saved, and as they read
  const suggestionFor = (path: string) => {
    const asked = [ ...ai?.questions.values() ?? [] ].find(one => path === one.path || path.endsWith(`/${one.path}`));
    const read = asked && editable && asked.value.length === 0
      ? aiNotes.find(note => note.question === asked.path && note.extracted) : undefined;
    // Several values only where the question takes several, or picks among options
    const values = asked && read?.extracted && (isMultiple(asked) || asked.options.length > 0)
      ? read.extracted.split(";").map(one => one.trim()).filter(Boolean)
      : [ read?.extracted?.trim() ?? "" ].filter(Boolean);
    return values.length > 0 ? values : undefined;
  };
  const toConfirm = (requirement: Requirement) => (isFormRequirement(requirement)
    ? questionsIn(requirement.items).filter(question => suggestionFor(question.path)).length : 0);
  // A question, opened and pointed out, editable or not
  const pointTo = (question: string) => {
    go(question.split("/")[0], false);
    pulseWhenThere(() => document.querySelector<HTMLElement>(
      `[data-question="${question}"], [data-question$="/${question}"]`), "center");
  };
  // The question a note is about
  const showQuestion = (note: ReviewNote) => {
    if (note.question) {
      pointTo(note.question);
    }
  };
  // PRETOTYPE: what a reviewer's point is about, its question or its document, by the first it names
  const placeOf = (subjects: string[]) => subjects.map(uuid => ai?.data.partOf.get(uuid)).find(Boolean);
  const groupTasks = studyOf(submission, approvals.map(one => ({ name: one.name, path: one.path, label: one.label,
    consulting: false, lettered: false }))).answering ?? {};
  const answering: Answering = {
    editable,
    // A group's answers go back to it by completing the team's task answering it, once the saves before it are done
    canSend: approval => Boolean(groupTasks[approval]),
    onSend: approval => queue(() => sendEvent(doFetch, groupTasks[approval], COMPLETE_EVENT)).then(onChanged),
    onAnswer: (issue, fields) => sendEvent(doFetch, path, "teamAnswer", { issue: issue.id, ...fields })
      .then(onChanged),
    // PRETOTYPE: a question about a point goes to its reviewers at once
    onAsk: (issue, text) => sendEvent(doFetch, path, "teamAnswer", { issue: issue.id, ask: text }).then(onChanged),
    // PRETOTYPE: a conversation shown is read, which its reviewers then see
    onRead: threadPath => void sendEvent(doFetch, path, "teamAnswer", { read: threadPath }).catch(() => undefined),
    about: issue => {
      const place = placeOf(issue.subjects);
      return place && (ai?.questions.get(place)?.text ?? parts.find(one => one.name === place)?.label);
    },
    onShow: issue => {
      const place = placeOf(issue.subjects);
      if (place && ai?.questions.has(place)) {
        pointTo(place);
      } else if (place) {
        go(place);
      }
    },
  };
  // The passage a note quotes, marked in its document: under the form the note is beside, on a wide screen, else
  // in place of the page
  const showPassage = (note: ReviewNote) => {
    const where = documentOf(note);
    if (where && part && isFormRequirement(part) && !narrow) {
      setPeek(note.id);
      setSelectedNote(note.id);
    } else if (where) {
      go(where);
      setSelectedNote(note.id);
      setTab("submission");
      setSideTab("notes");
    }
  };
  // PRETOTYPE: the REB's Letter of Review as the team received it, from the points of its last round in the words sent,
  // dated the day it was sent, signed by who sent it; answered in it rather than in the list of points
  const rebName = approvals.find(one => one.approverGroup === rebGroup)?.name;
  const progressGroups = approvals.map(one => ({ name: one.name, path: one.path, label: one.label, consulting: false,
    lettered: one.name === rebName }));
  const rebRow = rebName ? progressOf(progressGroups, reviewsOf(submission), studyOf(submission, progressGroups)).rows
    .find(row => row.name === rebName) : undefined;
  const round = rebRow?.issues ?? [];
  const roundIds = new Set(round.map(one => one.id));
  const rebNotes = (rebData?.notes ?? []).filter(note => note.kind === "issue" && roundIds.has(note.id));
  const sentAt = rebData?.letters.filter(one => one.outcome === "changes-requested").at(-1)?.at;
  const letterSections = new Map(isNode(submission.schemaVersion) ? Object.entries(submission.schemaVersion)
    .flatMap(([ name, part ]) => (isNode(part) && text(part.letterSection)
      ? [ [ name, text(part.letterSection) ] as const ] : [])) : []);
  const rebLetter = rebRow && round.length > 0 && rebData ? draftLetter({
    title: text(submission.title), identifier: text(submission.identifier), pi: text(submission.pi),
    about: note => answering.about({ subjects: note.subjects } as ProgressIssue) ?? "",
    issues: rebNotes.map(note => ({ ...note, text: wordingOf(note).text })),
    risks: [], reviewer: signer, group: "research ethics", template: text(rebNode?.letterTemplate) || undefined,
    sectionOf: note => [ ...letterSections ].find(([ name ]) => {
      const document = rebData.documents.get(name);
      return document && [ document.uuid, ...document.versions.map(one => one.uuid) ]
        .some(uuid => note.subjects.includes(uuid));
    })?.[1] ?? (note.topicPath ? topics.get(note.topicPath)?.letterSection : undefined),
    remarks: text(rebReview?.letterRemarks) || undefined, date: sentAt ? new Date(sentAt) : undefined,
  }) : undefined;
  // Answered while the REB waits on the team; opened by itself then, once a visit
  const letterEditable = editable && rebRow?.stage === "back";
  const answered = round.filter(isAnswered).length;
  if (rebLetter && letterEditable && !letterOpened) {
    setLetterOpened(true);
    setInLetter(true);
  }
  const lettering = inLetter && Boolean(rebLetter);
  // PRETOTYPE: beside the letter, the AI's notes only once asked for, as beside the reviewers'
  const notesHidden = lettering && !letterNotes;
  // What a point is about, its passage in its document or its question, beside the letter
  const showPoint = (id: string) => {
    const note = rebNotes.find(one => one.id === id);
    const where = note?.passage ? documentOf(note) : undefined;
    if (where) {
      go(where);
    } else if (note) {
      answering.onShow({ subjects: note.subjects } as ProgressIssue);
    }
  };
  const sendLetter = () => {
    if (!rebName) {
      return;
    }
    setSendingLetter(true);
    void answering.onSend(rebName).finally(() => setSendingLetter(false));
  };
  const sendButton = (
    <Button variant="contained" size="small" startIcon={<SendOutlined />} onClick={sendLetter}
      disabled={sendingLetter || answered < round.length}>
      Send your answers to the REB
    </Button>
  );
  const letterHeader = rebLetter && (
    <LetterHeader onClose={() => setInLetter(false)} summary={<>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {letterEditable ? `${answered} of ${round.length} answered` : rebRow?.detail}
      </Typography>
      {/* Over the page it shows or hides them on, as beside the reviewers' letter */}
      <FormControlLabel label="Show notes" sx={{ ml: 1, mr: 0 }}
        control={<Switch size="small" checked={letterNotes} onChange={event => setLetterNotes(event.target.checked)} />} />
    </>}>
      {letterEditable && rebName && answering.canSend(rebName) && (answered < round.length
        ? <Tooltip disableInteractive title="Answer each point first"><span>{sendButton}</span></Tooltip>
        : sendButton)}
    </LetterHeader>
  );
  const teamLetter = rebLetter && (
    <TeamLetter letter={rebLetter} editable={letterEditable} onShow={showPoint}
      points={new Map(round.map(one => [ one.id, { answer: one.answer, status: one.status, timeline: one.timeline,
        unreadThread: one.unread ? one.threadPath : undefined } ]))}
      onRead={answering.onRead}
      onAnswer={(id, fields) => answering.onAnswer({ id } as ProgressIssue, fields)}
      onAsk={(id, text) => answering.onAsk?.({ id } as ProgressIssue, text) ?? Promise.resolve()} />
  );
  const details = (note: ReviewNote) => (
    <AiNoteDetails note={note} question={questionOf(note)} onShowQuestion={() => showQuestion(note)} />
  );

  // What an entry says under its name: what it still lacks, while the team can give it, and what changed
  const marks = (requirement: Requirement) => {
    const count = changed.get(requirement.name);
    const lacking = editable && isIncomplete(requirement);
    const confirming = toConfirm(requirement);
    // PRETOTYPE: where the AI's reading of the protocol stands, on the protocol
    const read = requirement.name === protocol?.name && editable
      ? readingNow ? "AI reading…" : readUpToDate ? "Read by AI" : undefined : undefined;
    return lacking || count || confirming || read ? (
      <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 0.5, typography: "caption" }}>
        {lacking && (leftLacking(requirement) ? (
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, color: "warning.main" }}>
            <ErrorOutlineOutlined sx={{ fontSize: "0.9rem" }} />
            {isDocumentRequirement(requirement) ? "Not uploaded yet" : "Still to answer"}
          </Box>
        ) : (
          <Box component="span" sx={{ color: "text.secondary" }}>
            {isDocumentRequirement(requirement) ? "To upload" : "To answer"}
          </Box>
        ))}
        {read && (
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, color: "assistant.main" }}>
            <AutoAwesomeOutlined sx={{ fontSize: "0.9rem" }} />
            {read}
          </Box>
        )}
        {/* PRETOTYPE: what the AI suggested that the team has yet to confirm */}
        {confirming > 0 && (
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, color: "assistant.main" }}>
            <AutoAwesomeOutlined sx={{ fontSize: "0.9rem" }} />
            {`${confirming} to confirm`}
          </Box>
        )}
        {count ? (
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, color: "text.secondary" }}>
            <DifferenceOutlined sx={{ fontSize: "0.9rem" }} />
            {`${count} changed since sent back`}
          </Box>
        ) : null}
      </Box>
    ) : undefined;
  };

  // PRETOTYPE: while the AI reads the protocol, the parts wait for it, the contents dimmed and going nowhere
  const goFromContents = (to: string) => {
    if (!readingNow) {
      go(to);
    }
  };
  const waiting = readingNow ? { opacity: 0.5, pointerEvents: "none" } as const : {};
  const list = narrow ? (
    <Box sx={{ px: 1.5, pb: 1, ...waiting }} aria-disabled={readingNow || undefined}>
      <ContentsSelect entries={entries} forms={forms} current={chosen} readPart={formPart} onGo={goFromContents} />
    </Box>
  ) : (
    <PanelBody follow={chosen} noScrollbar>
      <Box sx={waiting} aria-disabled={readingNow || undefined}>
        <ContentsList
          entries={entries} forms={forms} current={chosen} readPart={formPart} onGo={goFromContents}
          label="Parts of the submission"
          facts={one => <>
            {marks(one)}
            {/* PRETOTYPE: how many notes the AI left on it, as the reviewers' contents count them */}
            {!notesHidden && !editable && <NoteCounts notes={notesOn(one)} />}
            {/* PRETOTYPE: the reviewer groups looking at it, all alike, none of them the team's */}
            <Box component="span" sx={{ display: "block", mt: 0.25, "&:empty": { display: "none" } }}>
              <GroupChips mine={[]} groups={groupsConcerning(one, groups)} />
            </Box>
          </>}
        />
      </Box>
    </PanelBody>
  );

  const file = part && isDocumentRequirement(part) ? fileFor(submission, part) : undefined;
  const containerOf = (requirement: Requirement) => (isNode(submission.schemaVersion)
    ? childrenOfType(submission.schemaVersion, "sch/FormRequirement").find(one => one["@path"] === requirement.path)
    : undefined);
  const container = part && !isDocumentRequirement(part) ? containerOf(part) : undefined;
  const answers = childrenOfType(submission, "sub/Answer");
  const selectNote = (note: ReviewNote) => {
    setSelectedNote(note.id);
    const question = note.question;
    if (question && !narrow) {
      document.querySelector(`[data-question="${question}"], [data-question$="/${question}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  };
  const readWhole = chosen === SUBMISSION_FORM && whole;
  const partNotes = readWhole ? forms.flatMap(notesOn) : part ? notesOn(part) : [];
  const peekNote = peek && part && isFormRequirement(part) && !narrow
    ? aiNotes.find(note => note.id === peek) : undefined;
  const peekPart = peekNote && parts.find(one => one.name === documentOf(peekNote));
  const peekFile = peekPart && isDocumentRequirement(peekPart) ? fileFor(submission, peekPart) : undefined;
  // PRETOTYPE: the way through the parts, and the request's next step after the last, under the page; alone, where
  // there is no part to show
  const navigation = (at >= 0 || step) && (
    <PartNavigation previous={at > 0 ? sequence[at - 1] : undefined}
      next={at >= 0 && at < sequence.length - 1 ? sequence[at + 1] : undefined}
      at={at >= 0 ? at : undefined} count={sequence.length} step={step} onGo={goTo} narrow={narrow}
      // PRETOTYPE: reading the protocol with AI, the protocol's next step, done before the form is filled in
      offer={readOffered ? { note: "The AI can suggest answers from it, for you to confirm.", action: (
        <Button variant="contained" startIcon={<AutoAwesomeOutlined />} onClick={() => askReading()}>
          Read with AI
        </Button>
      ) } : undefined}
      // PRETOTYPE: while the AI reads, nothing else is to be done but watch it or stop it
      running={readingNow ? (
        <Stack direction="row" sx={{ alignItems: "center", gap: { xs: 1, md: 2 } }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, color: "assistant.main", flexShrink: 0 }}>
            <AutoAwesomeOutlined sx={{ fontSize: "1.1rem" }} />
            {!narrow && <Typography variant="subtitle2" sx={{ whiteSpace: "nowrap" }}>AI reading</Typography>}
          </Stack>
          <Box sx={{ flex: 1, minWidth: 0, pr: 1 }}>
            <StepProgress steps={READING_PHASES} activeStep={READING_PHASES.indexOf(phase)} accent="assistant" />
          </Box>
          <Button color="error" disabled={askedToRead} onClick={() => askReading({ action: "stop" })}>Stop</Button>
        </Stack>
      ) : undefined} />
  );
  const page = part ?? readWhole ? (
    <Box ref={setPageColumn}
      sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", ...narrow ? {} : { minHeight: 0 } }}>
      {/* PRETOTYPE: a form is headed as a part of the Submission form, as the reviewers' are, the heading staying put
          as what is under it scrolls */}
      <Typography data-tour="page-title" variant="h6" component="h2"
        sx={{ mb: 0.5, alignSelf: "flex-start", ...narrow ? {} : { px: 2, pt: 1.5 } }}>
        {readWhole ? <PartTitle requirement={readWhole} reading={forms.find(one => one.name === formPart)} />
          : part && whole && isFormRequirement(part) ? <PartTitle requirement={whole} reading={part} />
            : part && <PartTitle requirement={part} />}
      </Typography>
      <Box data-form-scroller sx={{ flex: peekFile ? `${splitAt} 1 0` : 1, minHeight: 0, display: "flex",
        flexDirection: "column",
        ...narrow ? {} : { px: 2, pb: 1.5, overflowY: "auto" } }}>
        {/* PRETOTYPE: read whole, every form one after another, each headed by its name, which the contents go to */}
        {readWhole ? forms.map(one => {
          const items = containerOf(one);
          return (
            <Box key={one.name} id={`form-part-${one.name}`} data-form-part={one.name} sx={{ mt: 2.5, scrollMarginTop: 8 }}>
              <Typography variant="subtitle1" component="h3"
                sx={{ color: "primary.main", pb: 0.5, mb: 2, borderBottom: 1, borderColor: "divider" }}>
                {one.label}
              </Typography>
              {items && <FormItems container={items} answers={answers} level={0} />}
            </Box>
          );
        }) : part && <>
          {editable
            ? <SubmissionEditor key={part.name} path={path} queueSave={queue} onChanged={onChanged} only={part.name} />
            : container && <FormItems container={container} answers={answers} level={0} />}
          {file && (
            <DocumentShown key={file.url} file={file} notes={notesHidden ? [] : notesOn(part)} selected={selectedNote}
              onSelect={setSelectedNote} listContainer={narrow ? undefined : notesSlot} stacked={lettering}
              details={details} />
          )}
        </>}
      </Box>
      {/* PRETOTYPE: the document a note quotes, under the form, its title bar closing it, as the reviewers' second
          part is */}
      {peekFile && peekPart && <>
        <RowSplit at={splitAt} onAt={setSplitAt} container={() => pageColumn} label="Resize the form and the document" />
        <Box sx={{ flex: `${1 - splitAt} 1 0`, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, pl: 2, pr: 1, py: 0.5, borderBottom: 1,
            borderColor: "divider" }}>
            <Typography variant="h6" component="h2" sx={{ flex: 1, minWidth: 0, fontWeight: "fontWeightRegular" }}>
              <PartTitle requirement={peekPart} />
            </Typography>
            <Tooltip title="Close" disableInteractive>
              <IconButton aria-label={`Close ${peekPart.label}`} onClick={() => setPeek(undefined)}>
                <CloseOutlined />
              </IconButton>
            </Tooltip>
          </Stack>
          <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", px: 2, pb: 1.5 }}>
            <DocumentShown key={peekFile.url} file={peekFile} notes={notesOn(peekPart)} selected={selectedNote}
              onSelect={setSelectedNote} listContainer={null} details={details} />
          </Box>
        </Box>
      </>}
      {navigation}
    </Box>
  ) : undefined;

  // PRETOTYPE: the team asks the reviewers while they review the study or have sent it back
  const lifecycle = (Array.isArray(submission.tags) ? submission.tags : []).map(String);
  const canAsk = lifecycle.some(tag => tag.endsWith("in-review") || tag.endsWith("changes-requested"));
  const groupLabel = (group: string) => text(approvalNodes.find(one => one.approverGroup === group)?.label) || group;
  const teamQuestions = (ai?.data.notes ?? []).filter(note => note.kind === "teamQuestion");
  const askAgain = (question: ReviewNote, text: string) => sendEvent(doFetch, path, "teamAnswer",
    { issue: question.id, ask: text }).then(onChanged);
  const progress = sent && <>
    <SubmissionProgress submission={submission} approvals={approvals} compact={!narrow}
      answering={{ ...answering, letter: rebLetter && rebName ? { approval: rebName, onOpen: () => setInLetter(true) }
        : undefined }} />
    <TeamQuestions questions={teamQuestions} labelOf={groupLabel}
      aboutOf={question => (question.question ? ai?.questions.get(question.question)?.text : undefined)}
      onAsk={canAsk ? askAgain : undefined} onRead={answering.onRead} />
  </>;
  // While the team can change the study, or before it has a status, the AI's notes come first
  const checked = editable && check !== undefined && (check.review !== undefined || check.checking);
  const side = sideTab === "check" && checked ? "check" : progress ? sideTab === "check" ? "notes"
    : sideTab ?? (editable ? "notes" : "progress") : "notes";
  const notesLabel = <span>AI notes<Box component="span" sx={{ ml: 0.75, color: "text.secondary" }}>
    {partNotes.length}</Box></span>;
  const sideTabs = narrow ? (
    <FolderTabs value={tab} onChange={setTab} narrow label="What to show"
      tabs={[ { value: "submission", label: "Submission" }, { value: "notes", label: notesLabel },
        ...checked ? [ { value: "check" as const, label: "AI check" } ] : [],
        ...progress ? [ { value: "progress" as const, label: "Review status" } ] : [] ]} />
  ) : (
    <FolderTabs value={side} onChange={setSideTab} narrow={false} label="What to show beside the page"
      tabs={[ { value: "notes", label: notesLabel },
        ...checked ? [ { value: "check" as const, label: "AI check" } ] : [],
        ...progress ? [ { value: "progress" as const, label: "Review status" } ] : [] ]} />
  );
  // The answers the AI noted something about, marked as the reviewers' form marks them, each leading to its notes in
  // turn, and the notes to them
  const notesAbout = (question: string) => partNotes.filter(note => note.question
    && (question === note.question || question.endsWith(`/${note.question}`)));
  // PRETOTYPE: beside the letter, with the notes shown, each answer's notes under it, as the reviewers' form lists them
  const questionAt = (question: string) => [ ...ai?.questions.values() ?? [] ]
    .find(one => question === one.path || question.endsWith(`/${one.path}`));
  const answerMarks: AnswerMarks = {
    suggestionOf: suggestionFor,
    notesUnder: lettering && letterNotes ? question => {
      const asked = questionAt(question);
      return asked && (
        <QuestionNotes question={asked} notes={notesAbout(question)} onOpen={note => note.passage && showPassage(note)}
          formLabel={forms.find(one => asked.path.startsWith(`${one.name}/`))?.label} />
      );
    } : undefined,
    markOf: question => {
      if (notesHidden) {
        return undefined;
      }
      // A suggestion shows in the input itself, marked only while its note is the one looked at
      const about = notesAbout(question).filter(note => !note.suggested || note.id === selectedNote);
      return about.length > 0 ? { kind: kindInfo(about[0].kind).mark,
        selected: about.some(note => note.id === selectedNote),
        suggested: about.some(note => note.id === selectedNote && note.suggested) } : undefined;
    },
    select: (question, stay = false) => {
      const about = notesAbout(question);
      if (about.length === 0) {
        return;
      }
      const next = about[(about.findIndex(note => note.id === selectedNote) + 1) % about.length];
      setSelectedNote(next.id);
      // Beside the letter, the note shows over the page
      if (lettering) {
        return;
      }
      if (narrow && stay) {
        return;
      }
      setSideTab("notes");
      setProgressOpen(true);
      if (narrow) {
        setTab("notes");
      }
      pulseWhenThere(() => document.querySelector<HTMLElement>(`[data-note="${CSS.escape(next.id)}"]`), "nearest");
    },
  };

  // The AI's notes on the part being read: on a wide screen, a document lists its passages here itself
  const suggested = (ai?.notes ?? []).filter(note => note.extracted).length;
  const confirmLeft = forms.reduce((sum, one) => sum + toConfirm(one), 0);
  // PRETOTYPE: over the AI's notes, what its reading of the protocol gave, or that it is reading; reading it is the
  // protocol's own step, under its page
  const readingSummary = readingNow ? "The AI is reading your protocol. Its suggestions show here once it's done."
    : readingStatus === "unknown" ? "The demo has no reading for this protocol. Try one of the demo's protocols."
      : undefined;
  const readingPanel = editable && uploaded && (readingSummary ?? readingStatus === "done") && (
    <Typography variant="body2" sx={{ p: 1.5, pb: 0, flexShrink: 0, color: "text.secondary" }}>
      {readingSummary ?? <>
        {`The AI suggested ${suggested} ${suggested === 1 ? "answer" : "answers"} from your protocol. `}
        {confirmLeft > 0 ? `${confirmLeft} still to confirm in the form. ` : "You've gone through them all. "}
        <Link component="button" variant="body2" disabled={askedToRead} onClick={() => askReading()}>Read again</Link>
      </>}
    </Typography>
  );
  const cards = partNotes.length > 0 ? (
    <Stack spacing={1.5}>
      {partNotes.map(note => (
        <AiNoteCard key={note.id} note={note} question={questionOf(note)} selected={note.id === selectedNote}
          inForm={!part || isFormRequirement(part)}
          onSelect={() => selectNote(note)} onShowQuestion={() => showQuestion(note)}
          onShowPassage={part && isDocumentRequirement(part) ? undefined : () => showPassage(note)} />
      ))}
    </Stack>
  ) : <Typography variant="body2" sx={{ color: "text.secondary", textAlign: "center", py: 2 }}>
    The AI linked nothing here
  </Typography>;
  const notesPanel = file && !narrow ? (
    <Box ref={setNotesSlot} sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column",
      "&:empty::before": { content: "\"The AI linked nothing here\"", color: "text.secondary", typography: "body2",
        textAlign: "center", py: 2 } }} />
  ) : <PanelBody><Box sx={{ p: 1.5 }}>{cards}</Box></PanelBody>;

  // PRETOTYPE: the tours' steps, as the submission's standing and the screen's width have them
  const contentsStep: TourStep = { target: "[data-tour='contents']", placement: narrow ? "bottom" : "right-start",
    title: "Your submission", text: editable
      ? "Its parts, the sections of the form and then the documents. Select one to go to it. Each says when "
        + "questions are still to answer."
      : "Its parts, each with the reviewer groups looking at it and how many notes the AI left on it. Select one "
        + "to read it." };
  const stepsStep: TourStep = { target: "[data-tour='steps']", placement: "top", title: "One part after another",
    text: editable
      ? "Back and Next take you through the parts in order. Once you upload the protocol, the AI can read it from "
        + "here and suggest answers. After the last part, you send the submission from here."
      : "Back and Next take you through the parts in order." };
  const tourSteps: TourStep[] = editable ? [
    contentsStep,
    { target: "[data-tour='page-title']", placement: "bottom-start", title: "The part you're on",
      text: "Answer its questions, or upload its document. Each answer is saved as you go. The chips beside a "
        + "question name the reviewer groups who will look at it." },
    ...confirmLeft > 0 ? [ { target: "[data-suggestion]", placement: "bottom-start" as const,
      title: "Answers suggested by AI",
      text: "A dashed frame marks an answer the AI suggested from your protocol. Check it, then confirm it or "
        + "change it." } ] : [],
    stepsStep,
    { target: narrow ? "[data-tour='side-tabs']" : "[data-tour='side']", placement: narrow ? "bottom" : "left-start",
      title: "AI notes",
      text: "What the AI found for each answer, with the passage of the protocol it comes from. Select a note to "
        + "see its answer. Before you send, the AI checks the whole submission and lists anything to look at." },
    TOUR_AGAIN,
  ] : [
    contentsStep,
    { target: "[data-tour='page-title']", placement: "bottom-start", title: "What you sent",
      text: "The part you're on, as the reviewers read it." },
    stepsStep,
    { target: narrow ? "[data-tour='side-tabs']" : "[data-tour='side']", placement: narrow ? "bottom" : "left-start",
      title: "Review status",
      text: "Where the review stands, each reviewer group's approval, and anything they ask you to change or "
        + "answer.",
      before: () => {
        if (progress && !narrow) {
          setSideTab("progress");
          setProgressOpen(true);
        }
      } },
    TOUR_AGAIN,
  ];

  return (
    <TeamAskContext value={canAsk ? (question, groups) => setAskAbout({ question, groups }) : undefined}>
      <AskedByProvider approvals={approvalPaths.split("\n").filter(Boolean)}>
        <AnswerMarksContext value={answerMarks}>
          <GuidedTour key={editable ? "draft" : "sent"} steps={tourSteps} open={tour.open(!lettering && !readingNow)}
            onClose={tour.finish} />
          {/* On a wide screen, the workspace fills the window under the app bar, the panels side by side, each as tall
          as the others, scrolling on its own; on a phone, the submission, the AI's notes or the review status, chosen
          above them */}
          <Stack sx={{ gap: 1.5, height: { md: PANEL_HEIGHT } }}>
            {/* PRETOTYPE: the REB's letter in its own mode, under its header: beside the page or, on a phone, instead */}
            {lettering && letterHeader}
            {narrow && lettering && (
              <Paper sx={{ display: "flex", flexDirection: "column", mt: -1.5, borderTop: 0, borderTopLeftRadius: 0,
                borderTopRightRadius: 0 }}>
                {teamLetter}
              </Paper>
            )}
            {narrow && !lettering && (
              <Stack direction="row" sx={{ alignItems: "flex-end", gap: 1 }}>
                <Box data-tour="side-tabs" sx={{ flex: 1, minWidth: 0 }}>{sideTabs}</Box>
                <TourButton onClick={tour.start} />
              </Stack>
            )}
            {narrow && !lettering && tab === "progress" && progress && <Paper sx={{ p: 2 }}>{progress}</Paper>}
            {narrow && !lettering && tab === "notes" && <Paper sx={{ p: 1.5 }}>{readingPanel}{cards}</Paper>}
            {narrow && !lettering && tab === "check" && checked && (
              <Paper><AiCheckPanel check={check} toConfirm={confirmLeft} /></Paper>
            )}
            <Stack direction={{ xs: "column", md: "row" }}
              sx={{ gap: 1.5, alignItems: { xs: "stretch", md: "stretch" }, flex: { md: 1 }, minHeight: { md: 0 },
                ...narrow && (tab !== "submission" || lettering) ? { display: "none" } : {},
                ...lettering && !narrow ? { mt: -1.5 } : {} }}>
              {railOpen || narrow
                ? <ContentsRail title="Submission contents" narrow={narrow} onFold={() => setRailOpen(false)}
                  tour="contents">{list}</ContentsRail>
                : <FoldedContents label="Submission contents" onOpen={() => setRailOpen(true)} tour="contents" />}
              <WorkspacePage narrow={narrow} joined={railOpen} tour="page">
                {narrow ? page ?? navigation : (
                  <Box ref={setWorkArea} sx={{ display: "flex", height: "100%", minHeight: 0 }}>
                    {page ?? (
                      <Box sx={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                        {navigation}
                      </Box>
                    )}
                    {lettering && (
                      <SidePanel width={letterWidth} shown onWidth={setLetterWidth} container={() => workArea}
                        least={LETTER_LEAST} pageLeast={PAGE_LEAST} onReset={() => setLetterWidth(LETTER_WIDTH)}
                        resizeLabel="Resize the letter" plain>
                        {teamLetter}
                      </SidePanel>
                    )}
                    <SidePanel width={sideWidth} shown={progressOpen && !lettering} onWidth={setSideWidth}
                      container={() => workArea}
                      least={SIDE_LEAST} pageLeast={PAGE_LEAST} onReset={() => setSideWidth(SIDE_WIDTH)}
                      resizeLabel="Resize the panel beside the page" header={sideTabs} tour="side"
                      onFold={() => setProgressOpen(false)} foldLabel="Hide the AI notes and review status">
                      {/* Both kept, the inactive one hidden, so the document's list of passages stays in step */}
                      <Box sx={{ flex: 1, minHeight: 0, flexDirection: "column", display: side === "notes" ? "flex" : "none" }}>
                        {readingPanel}
                        {notesPanel}
                      </Box>
                      {progress && side === "progress" && <PanelBody><Box sx={{ p: 2 }}>{progress}</Box></PanelBody>}
                      {checked && side === "check" && (
                        <PanelBody><AiCheckPanel check={check} toConfirm={confirmLeft} /></PanelBody>
                      )}
                    </SidePanel>
                  </Box>
                )}
              </WorkspacePage>
              {!narrow && !progressOpen && !lettering && (
                <FoldedSide label="Show the AI notes and review status" current={side}
                  tabs={[ [ "notes", "AI notes" ], ...progress ? [ [ "progress", "Review status" ] as const ] : [] ]}
                  onOpen={tab => {
                    setSideTab(tab);
                    setProgressOpen(true);
                  }} />
              )}
            </Stack>
          </Stack>
        </AnswerMarksContext>
      </AskedByProvider>
      {askAbout && (
        <TeamAskDialog about={ai?.questions.get(askAbout.question)?.text ?? askAbout.question} groups={askAbout.groups}
          onClose={() => setAskAbout(undefined)}
          onSend={(group, text) => sendEvent(doFetch, path, "teamAnswer", { start: text, owner: group,
            question: askAbout.question, subjects: ai?.data.answers.get(askAbout.question)?.uuid ?? "" })
            .then(onChanged)} />
      )}
    </TeamAskContext>
  );
}
