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

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import ArrowDownwardOutlined from "@mui/icons-material/ArrowDownwardOutlined";
import ArrowUpwardOutlined from "@mui/icons-material/ArrowUpwardOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import ChevronRightOutlined from "@mui/icons-material/ChevronRightOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import DifferenceOutlined from "@mui/icons-material/DifferenceOutlined";
import HistoryOutlined from "@mui/icons-material/HistoryOutlined";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import KeyboardDoubleArrowRightOutlined from "@mui/icons-material/KeyboardDoubleArrowRightOutlined";
import OpenInFullOutlined from "@mui/icons-material/OpenInFullOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import SplitscreenOutlined from "@mui/icons-material/SplitscreenOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  DialogContentText,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tooltip,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
  type Theme,
} from "@mui/material";
import { type SystemStyleObject } from "@mui/system";

import type { MarkKind } from "@iap/documents-pdf-viewer/marksModel";
import { getPassageCardStyle } from "@iap/documents-pdf-viewer/passageStyles";
import type { DocumentSearch } from "@iap/documents-pdf-viewer/pdfViewerModel";
import ConfirmActionDialog from "@iap/frontend-commons/components/ConfirmActionDialog";
import { GuidedTour, TourButton, useTour, type TourStep } from "@iap/frontend-commons/components/GuidedTour";
import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import { usePublishedPageContext } from "@iap/frontend-commons/pageContext";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import TagChip from "@iap/tags/TagChip";

import {
  type FormItem,
  type FormQuestion,
  type FormRequirement,
  type Requirement,
  type SubmissionForm,
  isDocumentRequirement,
  isApprovalRequirement,
  isFormRequirement,
  isQuestion,
  SECTION,
} from "../submissionForm";
import { CHAIR_GROUP, CHAIR_USER, chairEmail, chairLink, firstName, LETTER_VIEW, WITH_CHAIR }
  from "./chairReview";
import { canSee, CommentAudiences, type CommentAudience } from "./commentVisibility";
import { ReviewerTopics, WRITTEN } from "./Composer";
import Countdown from "./Countdown";
import DocumentChangeCount from "./DocumentChangeCount";
import DocumentReview from "./DocumentReview";
import EmailPreview from "./EmailPreview";
import EscalateDialog from "./EscalateDialog";
import FormReview, { answerText, GroupChips, type ReviewActions } from "./FormReview";
import { SentLetter } from "./LetterDialog";
import { LetterBar, LetterPane, type LetterWriting } from "./LetterMode";
import LetterPage from "./LetterPage";
import NoteKindIcon, { KindCount } from "./noteIcons";
import { askEmail, emailText, issuesEmail } from "./notifyEmail";
import { GroupLabels, usePeopleNames, usePersonName } from "./people";
import { pulseWhenThere } from "./pulse";
import {
  type ApprovedDocument, approvalLetter, decisionLetter, draftLetter, letterText, localDay, oneYearFrom,
} from "./rebLetter";
import { writeComment } from "./reviewApi";
import { matches } from "./ReviewCards";
import { answersIn, changedAnswers, comparisonFor, groupShortName, isMine, kindInfo, NOTE_KINDS, notesAbout,
  askable, defaultNature, parseGroups, parseReview, parseTopics, raiseAsIssue, resubmittedAt, sentBackCopy, shortDate,
  withAnswerChanges, withNatures,
  withDone, withSent, keptVersions, asOfVersion, wordingOf,
  type NoteKind, type ReviewData, type ReviewedDocument, type ReviewGroup, type ReviewNote, type Topic } from "./reviewData";
import { clockOf } from "./reviewModel";
import ReviewPanel, { type Mismatch, type OthersRaised, type ReviewDoing, type RiskReview } from "./ReviewPanel";
import RowSplit from "./RowSplit";
import { SearchContext } from "./SearchHighlight";
import { documentText, formMatches, pageCounts } from "./searchSubmission";
import { FOLDED_WIDTH, PANEL_HEIGHT, PanelBody } from "./sidePanel";
import { withSources } from "./sources";
import SubmissionSearch from "./SubmissionSearch";
import { useCurrentUser, useMyGroups } from "./useCurrentUser";
import VersionMenu, { type SubmissionVersion } from "./VersionMenu";
import WholeNotes from "./WholeNotes";
import { ContentsRail, contentsEntrySx, FoldedContents, FoldedSide, FolderTabs, SidePanel, WorkspacePage }
  from "./workspace";

type Node = Record<string, unknown>;

// Renamed when the default changed, so every reviewer starts from it once
const KINDS_KEY = "iap.review.notesShown2";
const CONTENTS_OPEN_KEY = "iap.review.contentsOpen";
const SIDE_OPEN_KEY = "iap.review.sideOpen";
// How wide a panel folded to a rail is, as the contents and the submission under the review fold
// PRETOTYPE: the review over the whole workspace is a step in the browser's history, named in the address, so Back
// returns beside the page and a reload keeps it
const FULL_PARAM = "view";
const FULL_VIEW = "review";
const fullInAddress = () => new URLSearchParams(window.location.search).get(FULL_PARAM) === FULL_VIEW;
const letterInAddress = () => new URLSearchParams(window.location.search).get(FULL_PARAM) === LETTER_VIEW;
// PRETOTYPE: what the step into the letter's mode carries in the history, when taken on the page
const LETTER_STEP = "iapLetter";
// How big the round buttons folding the panels away are
const FOCUSED_KEY = "iap.review.focused";

// PRETOTYPE: a form's items with the answers the data has, as those of an older version
function withValues(items: FormItem[], data: ReviewData): FormItem[] {
  return items.map(item => isQuestion(item) ? { ...item, value: data.answers.get(item.path)?.values ?? [] }
    : { ...item, items: withValues(item.items, data) });
}

// A form's items with only the questions kept, and the sections still holding any
function prune(items: FormItem[], keep: (path: string) => boolean): FormItem[] {
  return items.flatMap((item): FormItem[] => {
    if (isQuestion(item)) {
      return keep(item.path) ? [ item ] : [];
    }
    const inner = prune(item.items, keep);
    return inner.length > 0 ? [ { ...item, items: inner } ] : [];
  });
}

// The kinds of notes shown, remembered in the reviewer's browser
function storeKinds(kinds: Set<NoteKind>): Set<NoteKind> {
  try {
    localStorage.setItem(KINDS_KEY, JSON.stringify([ ...kinds ]));
  } catch {
    // Remembered for this page only
  }
  return kinds;
}

// Whether a side panel is open, remembered in the reviewer's browser; undefined until they choose
function useStoredFlag(key: string): [ boolean | undefined, (open: boolean) => void ] {
  const [ flag, setFlag ] = useState<boolean | undefined>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? undefined : stored === "true";
    } catch {
      return undefined;
    }
  });
  const store = useCallback((open: boolean) => {
    setFlag(open);
    try {
      localStorage.setItem(key, String(open));
    } catch {
      // Remembered for this page only
    }
  }, [ key ]);
  return [ flag, store ];
}

// Every kind until the reviewer chooses, but the extracted answers, since those agreeing with the answer add little
// and those that do not are said under the answer anyway; and other reviewers' issues, which are theirs to pursue
const DEFAULT_KINDS: NoteKind[] = NOTE_KINDS.map(info => info.kind).filter(kind => kind !== "otherIssue");
// The kinds always shown, which the reviewer cannot turn off: none, every kind toggled as the reviewer chooses
const ALWAYS: NoteKind[] = [];
// PRETOTYPE: what the page marks while the review is open: what the review lists, the AI's concerns, the answers the
// protocol contradicts, and the reviewer's own issues
const REVIEW_MARKS = new Set<NoteKind>([ "aiIssue", "contradiction", "issue" ]);
// PRETOTYPE: beside the Letter of Review, the reviewer's issues and what can become one, with the other groups'
// issues as context; and only issues written
const LETTER_MARKS = new Set<NoteKind>([ "issue", "aiIssue", "contradiction", "comment", "otherIssue" ]);
const LETTER_WRITTEN: NoteKind[] = [ "issue" ];
// PRETOTYPE: what the notes hold, the rest: what helps read the submission and what reviewers say about it, the AI's
// linked answers, other groups' issues and the reviewers' comments; the reviewer's own assessment is the review's
const NOTES_TAB = new Set<NoteKind>([ "evidence", "otherIssue", "comment" ]);

// What the filters' counts take in, not only the part being read, as their numbers alone may suggest
const COUNTED_ACROSS = "Counted across all the parts listed in the contents";
// The filters, in one row, by how often they are wanted, other groups' issues last as they start hidden; each named so it
// stands alone, the AI's saying so in words as everything of its making must, the tooltip giving each kind's full name
// What can be on the whole submission rather than on a part, in the order it is listed
const WHOLE_KINDS: NoteKind[] = [ "comment", "otherIssue" ];
const FILTERS: NoteKind[] = [ "evidence", "comment", "otherIssue" ];
const SHORT_LABELS: Partial<Record<NoteKind, string>> = { evidence: "AI linked answers", comment: "Comments",
  otherIssue: "Others' issues" };

// Which of two parts shown one above the other
type Pane = "top" | "bottom";

// How wide the notes start, how narrow they may be dragged, and how much a part keeps beside them
const NOTES_WIDTH = 400;
// PRETOTYPE: how wide the Letter of Review starts beside the page in its own mode, and how narrow it can get
const LETTER_WIDTH = 760;
const LETTER_LEAST = 420;
const NOTES_LEAST = 240;
const PAGE_LEAST = 376;

// A document not being searched, as the part not worked in is, and what it tells back, nothing
const QUIET_SEARCH = { query: "", step: 0, previous: false };
// PRETOTYPE: the submission's forms read as one, in the contents and on the page
const SUBMISSION_FORM = "submission-form";
const SUBMISSION_FORM_LABEL = "Submission form";
// PRETOTYPE: the submission as one PDF, every part of it, which the contents tell apart from the other documents
const PACKAGE = "package";
// The room a part's icon takes before its name in the contents, which the Submission form's forms are indented by
const ICON_ROOM = 26;

// PRETOTYPE: what a part is, by an icon quieter than its name: the Submission form a clipboard, a document a page, the
// package a box
function PartIcon({ requirement, sx }: { requirement: Requirement; sx?: SystemStyleObject<Theme> }) {
  const Icon = requirement.name === SUBMISSION_FORM ? AssignmentOutlined
    : requirement.name === PACKAGE ? Inventory2Outlined : InsertDriveFileOutlined;
  return <Icon aria-hidden sx={{ color: "text.secondary", ...sx }} />;
}
const ignore = () => undefined;

// A share of a height, as kept in the browser
const isShare = (value: unknown): value is number => typeof value === "number" && value > 0 && value < 1;

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

// PRETOTYPE: what changed in a part since the submission was sent back, as its contents entry says it, and for a
// document, the versions to count its changes by
interface PartChange {
  shown: string;
  said: string;
  document?: { older: string; newer: string; uuid: string };
}

// Which tab the panel beside the page shows, the notes on what is read or the review
type SideTab = "notes" | "review";
const isSideTab = (value: unknown): value is SideTab => value === "notes" || value === "review";

// A width in pixels, as one kept in the browser should be
const isWidth = (value: unknown): value is number => typeof value === "number" && value > 0;

function storedKinds(): Set<NoteKind> {
  try {
    const stored = JSON.parse(localStorage.getItem(KINDS_KEY) ?? "null") as string[] | null;
    // PRETOTYPE: the discussion and notes to self chosen before, now comments
    const kinds = stored?.map(kind => (kind === "discussion" || kind === "note" ? "comment" : kind));
    return new Set(kinds ? NOTE_KINDS.map(info => info.kind).filter(kind => kinds.includes(kind)) : DEFAULT_KINDS);
  } catch {
    return new Set(DEFAULT_KINDS);
  }
}

// "29 notes: 18 extracted answers, 6 AI pre-review…", what a requirement's count is made of
function countText(notes: ReviewNote[]): string {
  const parts = NOTE_KINDS.map(info => [ info, notes.filter(note => note.kind === info.kind).length ] as const)
    .filter(([ , count ]) => count > 0)
    .map(([ info, count ]) => `${count} ${info.label.startsWith("AI") ? info.label : info.label.toLowerCase()}`);
  return `${notes.length} ${notes.length === 1 ? "note" : "notes"}: ${parts.join(", ")}`;
}

function questions(items: FormItem[]): FormQuestion[] {
  return items.flatMap(item => isQuestion(item) ? [ item ] : questions(item.items));
}


interface Loaded {
  submission: Node;
  form: SubmissionForm;
  approvals: Node[];
  // The forms every reviewer reads, whichever groups also draw on them
  everyone: Set<string>;
  // PRETOTYPE: the copies kept as reviewer groups sent it back, by the path of their version
  copies: Map<string, Node>;
  // PRETOTYPE: the section of a letter template issues on a document go in, by the document's requirement
  letterSections: Map<string, string>;
  // PRETOTYPE: the approvals that approve each document, by the document's name
  approvedBy: Map<string, string[]>;
}


const text = (value: unknown): string => typeof value === "string" ? value : "";

async function readAll(doFetch: ReturnType<typeof useAuthenticatedFetch>, path: string): Promise<Loaded> {
  const read = async (url: string) => {
    const response = await doFetch(url);
    if (!response.ok) {
      throw new Error(`This submission could not be loaded (${response.status})`);
    }
    return response.json() as Promise<Node>;
  };
  const [ submission, form ] = await Promise.all([ read(`${path}.deep.json`), read(`${path}.form.json`) ]);
  const requirements = (form as unknown as SubmissionForm).requirements;
  const approvals = await Promise.all(requirements.filter(one => one.type === "sch/ApprovalRequirement")
    .map(one => read(`${one.path}.2.json`)));
  const version = typeof submission.schemaVersion === "object" && submission.schemaVersion !== null
    ? await read(`${text((submission.schemaVersion as Node)["@path"])}.1.json`) : {};
  const everyone = new Set(Object.entries(version)
    .filter(([ , part ]) => typeof part === "object" && part !== null && (part as Node).audience === "everyone")
    .map(([ name ]) => name));
  // A copy that cannot be read only leaves its comparison out
  const kept = [ ...new Set(Object.values(submission).map(child => typeof child === "object" && child !== null
    ? text((child as Node).sentBackCopy) : "").filter(Boolean)) ];
  const copies = new Map((await Promise.all(kept.map(copy => read(`${copy}/jcr:frozenNode.deep.json`)
    .then(node => [ copy, node ] as const, () => undefined))))
    .filter((one): one is readonly [ string, Node ] => one !== undefined));
  const letterSections = new Map(Object.entries(version)
    .filter(([ , part ]) => typeof part === "object" && part !== null && text((part as Node).letterSection))
    .map(([ name, part ]) => [ name, text((part as Node).letterSection) ]));
  // PRETOTYPE: the approvals that approve each document, by the document's name, as the schema says
  const approvedBy = new Map(Object.entries(version)
    .filter(([ , part ]) => typeof part === "object" && part !== null && Array.isArray((part as Node).approvedBy))
    .map(([ name, part ]) => [ name, ((part as Node).approvedBy as unknown[]).map(String) ]));
  return { submission, form: form as unknown as SubmissionForm, approvals, everyone, copies, letterSections,
    approvedBy };
}


// The answer to a question of a form, as its options call it
function answerTo(items: FormItem[], question: string): string {
  const asked = questions(items).find(item => item.path === question);
  return asked ? answerText(asked, asked.value) : "";
}

// PRETOTYPE: what goes to the study team, in the group's letter or email: its open issues not asked already nor left
// out, in a colleague's rewording where there is one
function sentIssuesOf(issues: ReviewNote[]): ReviewNote[] {
  return issues.filter(note => !note.asked && !note.leftOutBy).map(note => ({ ...note, text: wordingOf(note).text }));
}

// PRETOTYPE: the comments the reader may read, the reader's own to change, as the Chair reading a coordinator's
// review reads them as themselves
function withReadableComments(data: ReviewData, reader: string, readerGroups: string[]): ReviewData {
  return { ...data, notes: data.notes.filter(note => note.kind !== "comment" || canSee(note, reader, readerGroups))
    .map(note => (note.kind === "comment" ? { ...note, mine: note.author === reader,
      replies: note.replies.map(reply => ({ ...reply, mine: reply.author === reader })) } : note)) };
}

// PRETOTYPE. A submission as its reviewer works through it: its contents down the side, in the schema's order,
// each saying which reviewer groups it concerns, the reviewer's own stand out; the requirement they are on in the
// middle, compact for a form and whole for a document, with everything written about it, of the kinds they
// choose to see; their issues on the other side.
export default function ReviewScreen({ path }: { path: string }) {
  const doFetch = useAuthenticatedFetch();
  const me = useCurrentUser();
  const myGroups = useMyGroups(me);
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("md"));
  const [ loaded, setLoaded ] = useState<Loaded>();
  const [ error, setError ] = useState<string>();
  const [ selected, setSelected ] = useState<string>();
  // PRETOTYPE: until when the REB's approval of this submission's documents holds, as the reviewer sets it on approving
  const [ validUntil, setValidUntil ] = useState(() => localDay(oneYearFrom(new Date())));
  // PRETOTYPE: a mark followed while the review is open, for the review to show where it lists it
  const [ revealed, setRevealed ] = useState<{ id: string; at: number }>();
  // PRETOTYPE: an issue written from the page while the notes are shown, by what it says, to open in the review once
  // it is read back
  const [ pendingIssue, setPendingIssue ] = useState<{ text: string; at: number }>();
  // PRETOTYPE: the review's contents folded away, to give its page the room; beside the page, its tabs go too, its page
  // saying where it is
  const [ listFolded, setListFolded ] = useStoredSetting("iap.review.listFolded", false, isFlag);
  const [ shown, setShown ] = useState(storedKinds);
  // Whether notes dismissed, resolved or addressed by an issue are shown, faded, rather than left out
  const [ showDone, setShowDone ] = useStoredSetting("iap.review.showDone", false, isFlag);
  // PRETOTYPE: what the notes beside the page are searched for, as the review's cards are
  const [ noteQuery, setNoteQuery ] = useState("");
  // PRETOTYPE: whether what changed since the submission was last sent back is shown
  const [ showChanges, setShowChanges ] = useStoredSetting("iap.review.showChanges", true, isFlag);
  // A note done with that a link led to, shown all the same while it is the one selected
  const [ peek, setPeek ] = useState<string>();
  // PRETOTYPE: an older version of the submission being read instead of the latest, by the path of its copy
  const [ viewing, setViewing ] = useState<string>();
  // Going to a note by path, for the cards, set once what is shown is known
  const showNote = useRef<(id: string) => void>(undefined);
  // What is shown: the kinds the reviewer chose, and those always shown, of those the notes hold
  const showing = useMemo(() => new Set<NoteKind>([ ...shown, ...ALWAYS ].filter(kind => NOTES_TAB.has(kind))),
    [ shown ]);
  const [ mark, setMark ] = useState<{ id?: string; page?: number }>({});
  // PRETOTYPE: a second part shown under the first, to compare them, with its own selected note and page; the part
  // being worked in, whose notes are listed; and how much of the height the upper one takes
  const [ below, setBelow ] = useState<string>();
  const [ belowMark, setBelowMark ] = useState<{ id?: string; page?: number }>({});
  const [ active, setActive ] = useState<Pane>("top");
  const [ splitAt, setSplitAt ] = useStoredSetting("iap.review.splitAt", 0.5, isShare);
  // The column the notes of the part being worked in are listed in, the parts beside it, and its width
  const [ notesSlot, setNotesSlot ] = useState<HTMLElement | null>(null);
  // PRETOTYPE: the form of the Submission form being read, as its scroll passes them
  const [ formPart, setFormPart ] = useState<string>();
  // Whether the scroll no longer says which form is read, as once a chosen note did, until the reader scrolls themselves
  const formPartHeld = useRef(false);
  // PRETOTYPE: of two parts, where each one's title bar takes a document's button writing about it
  const [ writeSlots, setWriteSlots ] = useState<Record<Pane, HTMLElement | null>>({ top: null, bottom: null });
  // One callback for each, kept from one render to the next, as React calls a new one with the slot again each time
  const writeSlotRefs = useMemo(() => {
    const keep = (pane: Pane) => (slot: HTMLElement | null) =>
      setWriteSlots(slots => (slots[pane] === slot ? slots : { ...slots, [pane]: slot }));
    return { top: keep("top"), bottom: keep("bottom") };
  }, []);
  const [ workArea, setWorkArea ] = useState<HTMLElement | null>(null);
  const [ paneColumn, setPaneColumn ] = useState<HTMLElement | null>(null);
  const [ workWidth, setWorkWidth ] = useState<number>();
  useEffect(() => {
    if (!workArea) {
      return undefined;
    }
    const observer = new ResizeObserver(([ entry ]) => setWorkWidth(entry.contentRect.width));
    observer.observe(workArea);
    return () => observer.disconnect();
  }, [ workArea ]);
  // How wide the notes beside a form's questions or a document are, as the reader last dragged them, everywhere
  const [ notesWidth, setNotesWidth ] = useStoredSetting("iap.review.notesWidth", NOTES_WIDTH, isWidth);
  // PRETOTYPE: the letter's own width in its mode, kept apart, so leaving it finds the panels as they were
  const [ letterWidth, setLetterWidth ] = useStoredSetting("iap.review.letterWidth", LETTER_WIDTH, isWidth);
  // The contents entry being read, and, when it has scrolled out of the list, the edge it left by, where a copy of it
  // stays pinned
  const [ readEntry, setReadEntry ] = useState<HTMLElement | null>(null);
  const [ pinned, setPinned ] = useState<"above" | "below">();
  useEffect(() => {
    const root = readEntry?.closest<HTMLElement>("[data-panel-body]");
    if (!readEntry || !root) {
      return undefined;
    }
    const observer = new IntersectionObserver(([ seen ]) => setPinned(seen.isIntersecting ? undefined
      : seen.boundingClientRect.top < (seen.rootBounds?.top ?? 0) ? "above" : "below"), { root });
    observer.observe(readEntry);
    return () => observer.disconnect();
  }, [ readEntry ]);
  const [ dialog, setDialog ]
    = useState<"board" | "approve" | "recommend" | "sentLetter" | "changes" | "toChair" | "chairSend" | "chairReturn">();
  const [ chosenTab, setSideTab ] = useStoredSetting<SideTab>("iap.review.sideTab", "notes", isSideTab);
  // Whether the review is shown over the whole workspace, its contents and page, rather than beside the page
  const [ reviewFull, setReviewFull ] = useState(fullInAddress);
  // Over the whole workspace, it is the review shown, whichever tab was chosen before, as on a reload
  const sideTab: SideTab = reviewFull ? "review" : chosenTab;
  // PRETOTYPE: how many changes the viewer showing a document counts, by the document, kept as it last said
  const [ changeCounts, setChangeCounts ] = useState<Record<string, number>>({});
  const countChanges = useCallback((uuid: string, count: number) =>
    setChangeCounts(counts => (counts[uuid] === count ? counts : { ...counts, [uuid]: count })), []);
  const leaveFull = useCallback(() => {
    setReviewFull(false);
  }, []);
  // PRETOTYPE: the Letter of Review in its own mode, as the address says: a reload comes back to it, another
  // submission does not open on it, and Back leaves it
  const [ letterMode, setLetterMode ] = useState(letterInAddress);
  // PRETOTYPE: a guided tour of the review, and one of the letter's mode, each shown the first time, and again on asking
  const reviewTour = useTour("review");
  const letterTour = useTour("letter");
  const startTour = () => (letterMode ? letterTour : reviewTour).start();
  // PRETOTYPE: the submission's contents in the letter's mode, folded each time it opens, apart from the usual ones;
  // and whether the page there shows the notes issues can be made of, or only the letter's issues
  const [ letterRail, setLetterRail ] = useState(false);
  // Hidden to start with, for the calmest page, under a key of its own so a choice kept from before does not carry over
  const [ letterNotes, setLetterNotes ] = useStoredSetting("iap.review.letterNotesShown", false, isFlag);
  // Whether the step in the history that spread the review was taken on this page, rather than before a reload, so
  // that going back to it does not load the page again
  const spreadHere = useRef(false);
  // Back and Forward follow the address
  useEffect(() => {
    const follow = () => {
      spreadHere.current = fullInAddress() && spreadHere.current;
      setLetterMode(letterInAddress());
      if (fullInAddress()) {
        setReviewFull(true);
      } else {
        leaveFull();
      }
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [ leaveFull ]);
  const spreadReview = useCallback((spread: boolean) => {
    const address = new URL(window.location.href);
    if (spread) {
      if (!fullInAddress()) {
        address.searchParams.set(FULL_PARAM, FULL_VIEW);
        window.history.pushState(null, "", address);
        spreadHere.current = true;
      }
      setSideTab("review");
      setReviewFull(true);
    } else if (spreadHere.current) {
      // Its own step in the history, undone as Back would
      spreadHere.current = false;
      window.history.back();
    } else {
      // Opened from the address itself, as on a reload: nothing on this page to go back to
      address.searchParams.delete(FULL_PARAM);
      window.history.replaceState(null, "", address);
      leaveFull();
    }
  }, [ leaveFull, setSideTab ]);
  // Into the letter's mode, as its own step in the history, or in place of the review over the whole workspace. The
  // step says it was taken here, so leaving goes back to before it rather than adding another
  const openLetter = useCallback(() => {
    const address = new URL(window.location.href);
    address.searchParams.set(FULL_PARAM, LETTER_VIEW);
    if (fullInAddress()) {
      window.history.replaceState(window.history.state as unknown, "", address);
    } else if (!letterInAddress()) {
      window.history.pushState({ [LETTER_STEP]: true }, "", address);
    }
    setReviewFull(false);
    setLetterRail(false);
    setLetterMode(true);
  }, []);
  const closeLetter = useCallback(() => {
    const step = window.history.state as Record<string, unknown> | null;
    if (step?.[LETTER_STEP] === true) {
      window.history.back();
    } else {
      const address = new URL(window.location.href);
      address.searchParams.delete(FULL_PARAM);
      window.history.replaceState(null, "", address);
      setLetterMode(false);
    }
  }, []);
  useEffect(() => {
    if (!letterMode) {
      return undefined;
    }
    const escape = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.key === "Escape" && !event.defaultPrevented
        && !document.querySelector(".MuiModal-root:not(.MuiModal-hidden)")
        && !target?.closest("input, textarea, select, [contenteditable='true']")) {
        closeLetter();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [ letterMode, closeLetter ]);
  // Esc leaves it too, unless it is closing something over it, or changing what is being written
  useEffect(() => {
    if (!reviewFull) {
      return undefined;
    }
    const escape = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.key === "Escape" && !event.defaultPrevented
        && !document.querySelector(".MuiModal-root:not(.MuiModal-hidden)")
        && !target?.closest("input, textarea, select, [contenteditable='true']")) {
        spreadReview(false);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [ reviewFull, spreadReview ]);
  const full = reviewFull;
  const [ railOpen = true, setRailOpen ] = useStoredFlag(CONTENTS_OPEN_KEY);
  // Whether the panel of notes and review beside the page is open, as the contents on the other side can be folded
  const [ sideOpen = true, setSideOpen ] = useStoredFlag(SIDE_OPEN_KEY);
  // Over the whole workspace, or on a narrow screen where it is a tab of its own, it cannot be folded away
  const sideShown = sideOpen || full || narrow;
  // Whether the reviewer sees only what concerns them, as they start, or the whole submission
  const [ focused = true, setFocused ] = useStoredFlag(FOCUSED_KEY);
  // PRETOTYPE: the REB Chair, with a coordinator's letter waiting on them, reads the review as that coordinator's, whose
  // issues the letter is drawn from
  const chairing = useMemo(() => (loaded && myGroups.includes(CHAIR_GROUP) ? Object.values(loaded.submission)
    .filter((node): node is Node => typeof node === "object" && node !== null && !Array.isArray(node))
    .find(node => node["sling:resourceType"] === "sub/Review" && Array.isArray(node.tags)
      && node.tags.map(String).includes(WITH_CHAIR)) : undefined), [ loaded, myGroups ]);
  const chairOf = chairing ? text(chairing.reviewer) : undefined;
  const subject = chairOf ?? me;
  const myName = usePersonName(subject ?? "");
  // PRETOTYPE: the Chair's own name, as the approval they give is signed by them
  const ownName = usePersonName(me ?? "");
  const chairName = usePersonName(CHAIR_USER);
  const [ returnNote, setReturnNote ] = useState("");
  // PRETOTYPE: the questions that could be asked of the study team, while the reviewer chooses which and makes sure
  const [ asking, setAsking ] = useState<ReviewNote[]>();
  const [ askChosen, setAskChosen ] = useState<Set<string>>(new Set());
  const [ query, setQuery ] = useState("");

  // Bumped after anything is written, so the page reads the submission again
  const [ reloads, setReloads ] = useState(0);
  const load = useCallback(() => setReloads(current => current + 1), []);
  const retry = useCallback(() => {
    setError(undefined);
    load();
    return Promise.resolve();
  }, [ load ]);
  useEffect(() => {
    let current = true;
    readAll(doFetch, path)
      .then(read => current && setLoaded(read))
      .catch((failure: unknown) => current && setError(failure instanceof Error ? failure.message : String(failure)));
    return () => {
      current = false;
    };
  }, [ doFetch, path, reloads ]);

  const schema = loaded && typeof loaded.submission.schemaVersion === "object" && loaded.submission.schemaVersion
    ? String((loaded.submission.schemaVersion as Node)["@path"]) : "";
  const topics = useMemo(() => loaded ? parseTopics(loaded.approvals, schema) : new Map<string, Topic>(),
    [ loaded, schema ]);
  // PRETOTYPE: the copy kept when the reader's group sent the submission back, which documents and answers are
  // compared with
  const sentBack = useMemo(() => loaded ? sentBackCopy(loaded.submission, myGroups) : undefined, [ loaded, myGroups ]);
  const kept = useMemo(() => sentBack && loaded?.copies.get(sentBack.path), [ sentBack, loaded ]);
  // PRETOTYPE: the versions kept as reviewer groups sent the submission back, oldest first, and the one being read
  // instead of the latest, if any, with its copy
  const versions = useMemo(() => loaded ? keptVersions(loaded.submission) : [], [ loaded ]);
  const viewed = versions.find(one => one.path === viewing);
  const viewedCopy = viewed && loaded?.copies.get(viewed.path);
  // Compared with it always, a document with the version before its latest when there is no copy, so that notes say
  // how what they are about changed; the documents and forms show the changes only while the reviewer asks
  const copy = kept;
  const comparing = (document: ReviewedDocument) => viewed ? undefined : comparisonFor(document, kept);
  const sentBackAt = sentBack?.at;
  // What the AI read for each answer is shown as its source or a contradiction, or not at all
  // PRETOTYPE: the groups consulting for the approving ones, asking questions rather than requiring changes
  const consultingGroups = useMemo(() => new Set((loaded?.approvals ?? [])
    .filter(approval => approval.consulting === true).map(approval => text(approval.approverGroup))), [ loaded ]);
  // The reviewer group the reviewer reviews this submission for, whose reviews are read as one
  const myGroup = useMemo(() => (loaded?.approvals ?? []).map(approval => text(approval.approverGroup))
    .find(group => myGroups.includes(group)), [ loaded, myGroups ]);
  const data: ReviewData | undefined = useMemo(() => loaded && subject
    ? withAnswerChanges({ ...withNatures(withDone(withSent(withSources(
      withReadableComments(parseReview(loaded.submission, schema, subject, topics, myGroup), me ?? "", myGroups),
      loaded.form.requirements.filter(isFormRequirement).flatMap(one => questions(one.items))))), consultingGroups),
    before: copy && answersIn(copy, schema), changesShown: showChanges }, sentBackAt)
    : undefined, [ loaded, schema, subject, me, myGroups, myGroup, topics, copy, sentBackAt, showChanges,
    consultingGroups ]);
  const returnedBy = usePersonName(data?.returned?.by ?? "");
  // PRETOTYPE: the questions whose answers changed since the submission was last sent back
  const changed = data ? changedAnswers(data) : new Set<string>();
  // What the pages and their notes show: what is done with only when the reviewer asks
  const peeking = peek !== undefined && (mark.id === peek || belowMark.id === peek) ? peek : undefined;
  // PRETOTYPE: what the pages, the contents and the notes show, the version being read, as it was then; the review
  // stays the latest's
  const seen = useMemo(() => data && viewed && viewedCopy ? asOfVersion(data, viewedCopy, schema, viewed.at) : data,
    [ data, viewed, viewedCopy, schema ]);
  const viewData: ReviewData | undefined = useMemo(() => seen && (showDone ? seen
    : { ...seen, notes: seen.notes.filter(note => !note.done || note.id === peeking) }), [ seen, showDone, peeking ]);
  // Each reviewer group as its approval calls it for short, to say whose another reviewer's issue is
  const groupLabels = useMemo(() => new Map((loaded?.approvals ?? []).map(approval =>
    [ text(approval.approverGroup), groupShortName(text(approval.label)) ] as const)), [ loaded ]);
  // The reviewer's group by its short name, when they review for only one
  const myGroupNames = (loaded?.approvals ?? []).filter(approval => myGroups.includes(text(approval.approverGroup)))
    .map(approval => groupShortName(text(approval.label)));
  const myGroupName = myGroupNames.length === 1 ? myGroupNames[0] : undefined;
  // The risks the reviewer's groups weigh, which their issues are filed under
  const reviewerTopics = useMemo(() => {
    const approvals = new Set((loaded?.approvals ?? [])
      .filter(approval => myGroups.includes(text(approval.approverGroup))).map(approval => text(approval["@name"])));
    return { mine: [ ...topics.values() ].filter(topic => approvals.has(topic.approval)), all: topics };
  }, [ loaded, myGroups, topics ]);
  const groups = useMemo(() => loaded ? parseGroups(loaded.approvals, schema) : new Map<string, ReviewGroup[]>(),
    [ loaded, schema ]);
  // Focused, every question shown is the reviewer's, so only the other groups asking it are named on it
  const othersGroups = useMemo(() => new Map([ ...groups ].map(([ part, asking ]) =>
    [ part, asking.filter(one => !myGroups.includes(one.group)) ] as const)), [ groups, myGroups ]);
  const requirements = useMemo(() => (loaded?.form.requirements ?? []).filter(one =>
    isFormRequirement(one) || (isDocumentRequirement(one) && data?.documents.has(one.name))), [ loaded, data ]);
  const everyone = loaded?.everyone;
  const minePart = useCallback((part: string) => Boolean(everyone?.has(part.split("/")[0]))
    || isMine(part, groups, myGroups), [ everyone, groups, myGroups ]);
  const mine = useCallback((requirement: Requirement) => isFormRequirement(requirement)
    ? questions(requirement.items).some(question => minePart(question.path))
    : minePart(requirement.name), [ minePart ]);
  // Focused, each form keeps only the questions concerning the reviewer, and the contents only the requirements
  // that keep any, or the document concerning them; and the one being read, however they got there
  const trimmedParts = useMemo(() => focused ? requirements.map(one => isFormRequirement(one)
    ? { ...one, items: prune(one.items, minePart) } : one) : requirements, [ focused, requirements, minePart ]);
  // PRETOTYPE: the forms read as one, the Submission form, listed where the first of them is, each form a part of it,
  // which the contents list under it to go to; the documents each apart
  const formNames = useMemo(() => new Set(requirements.filter(isFormRequirement).map(one => one.name)),
    [ requirements ]);
  const formParts = trimmedParts.filter(isFormRequirement).filter(one => !focused || mine(one));
  const trimmed = useMemo(() => {
    const forms = trimmedParts.filter(isFormRequirement).filter(one => !focused || mine(one));
    const first = trimmedParts.findIndex(isFormRequirement);
    const whole: FormRequirement | undefined = forms.length > 0 ? { ...forms[0], name: SUBMISSION_FORM,
      label: SUBMISSION_FORM_LABEL, description: undefined,
      items: forms.map(one => ({ name: one.name, type: SECTION, label: one.label, items: one.items })) } : undefined;
    return trimmedParts.flatMap((one, index) => isFormRequirement(one) ? index === first && whole ? [ whole ] : []
      : [ one ]);
  }, [ trimmedParts, focused, mine ]);
  // The first requirement concerning the reviewer, until they choose another
  const top = trimmed.find(one => one.name === selected) ?? trimmed.find(mine) ?? trimmed.at(0);
  const bottom = below && below !== top?.name && !narrow ? trimmed.find(one => one.name === below) : undefined;
  // The part being worked in: the one the search, the contents and the notes listed follow
  const current = active === "bottom" && bottom ? bottom : top;
  const listed = focused ? trimmed.filter(one => one === top || one === bottom || mine(one)) : trimmed;

  // The reviewer groups a requirement concerns: those any of its questions, or the document, matters to
  const groupsOf = (requirement: Requirement): ReviewGroup[] | undefined => {
    const parts = isFormRequirement(requirement) ? questions(requirement.items).map(question => question.path)
      : [ requirement.name ];
    const found = new Map<string, ReviewGroup>();
    parts.forEach(part => groups.get(part)?.forEach(group => found.set(group.name, group)));
    return found.size > 0 ? [ ...found.values() ] : undefined;
  };

  // PRETOTYPE: what changed in a part since the submission was last sent back, as its contents entry says it: a document's
  // new version, with the versions to count its changes by, or how many of a form's answers changed
  const changeOf = (requirement: Requirement): PartChange | undefined => {
    if (!data || !showChanges || viewed) {
      return undefined;
    }
    if (isFormRequirement(requirement)) {
      const many = questions(requirement.items).filter(question => changed.has(question.path)).length;
      return many > 0 ? { shown: String(many),
        said: `${many} ${many === 1 ? "answer" : "answers"} changed since it was sent back` } : undefined;
    }
    const document = data.documents.get(requirement.name);
    const compared = document && comparing(document);
    return compared ? { shown: "New", said: `${compared.current}, newer than the one sent back`,
      document: { older: compared.url, newer: document.url, uuid: document.uuid } } : undefined;
  };
  // What each part has to read, counted in the contents: a note done with that a link shows meanwhile is not
  const notesOf = useCallback((requirement: Requirement, withDone = showDone): ReviewNote[] => {
    if (!seen) {
      return [];
    }
    const counted = seen.notes.filter(note => withDone || !note.done);
    if (isFormRequirement(requirement)) {
      const uuids = questions(requirement.items)
        .map(question => seen.answers.get(question.path)?.uuid).filter((one): one is string => Boolean(one));
      return notesAbout(counted, uuids);
    }
    const document = seen.documents.get(requirement.name);
    return document
      ? notesAbout(counted, [ document.uuid, ...document.versions.map(one => one.uuid) ])
        .filter(note => note.passage !== undefined || note.subjects.includes(document.uuid))
      : [];
  }, [ seen, showDone ]);
  // The reviewers' comments and the other groups' issues on the whole submission,
  // rather than on a question or passage, as the queue shows them; those done with only when the reviewer asks, as on
  // the parts
  // PRETOTYPE: a note searched for by what it says, the passage it quotes and what was replied to it
  const noteFound = (note: ReviewNote) => !noteQuery.trim() || matches(noteQuery, note.text, note.suggestion,
    note.passage?.quote, note.topic, note.citation, ...note.replies.map(reply => reply.text));
  const wholeNotes = ((viewData ?? data)?.notes ?? []).filter(note => WHOLE_KINDS.includes(note.kind)
    && note.subjects.length === 0 && !note.passage && (showDone || !note.done) && noteFound(note));
  // Bumped to unfold what is on the whole submission
  const [ wholeOpened, setWholeOpened ] = useState(0);
  // What the filters count: the notes of the parts the contents list, each once though it is about two of them, as a
  // contradiction is about an answer and the protocol, and those on the whole submission
  const listedNotes = [ ...new Map([ ...listed.flatMap(one => notesOf(one, true)), ...wholeNotes ]
    .map(note => [ note.id, note ])).values() ];
  const kindCount = (kind: NoteKind) => listedNotes.filter(note => note.kind === kind && (showDone || !note.done)
    && noteFound(note)).length;


  // PRETOTYPE: who a comment can be for: the submission's reviewer groups, and the reviewers known on it, by the
  // reviews they opened and what they wrote, with the demo's one Chair
  const reviewerNames = useMemo(() => {
    const found = new Set<string>([ CHAIR_USER ]);
    for (const node of Object.values(loaded?.submission ?? {})) {
      if (typeof node !== "object" || node === null || Array.isArray(node)) {
        continue;
      }
      const child = node as Node;
      if (child["sling:resourceType"] === "sub/Review" && text(child.reviewer)) {
        found.add(text(child.reviewer));
      }
      if (child["sling:resourceType"] === "sub/Discussion") {
        Object.values(child).filter((one): one is Node => typeof one === "object" && one !== null)
          .forEach(one => one.author && found.add(text(one.author)));
      }
    }
    found.delete(me ?? "");
    return [ ...found ].sort();
  }, [ loaded, me ]);
  const reviewerLabels = usePeopleNames(reviewerNames);
  const commentAudience: CommentAudience = useMemo(() => ({
    myGroup: myGroup ? { name: myGroup, label: groupLabels.get(myGroup) ?? myGroup } : undefined,
    groups: [ ...groupLabels ].map(([ name, label ]) => ({ name, label })),
    people: reviewerNames.map(name => ({ name, label: reviewerLabels.get(name) ?? name })),
  }), [ myGroup, groupLabels, reviewerNames, reviewerLabels ]);
  // PRETOTYPE: whether the reviewer's group consults for the approving ones, and so what their new issues are unless
  // they say otherwise
  const consulting = consultingGroups.has(myGroup ?? "");
  // The risks, and the type a new issue has unless the reviewer says otherwise, for the note editors
  const topicsWritten = useMemo(() => ({ ...reviewerTopics, nature: defaultNature(consulting) }),
    [ reviewerTopics, consulting ]);
  const actions: ReviewActions = useMemo(() => ({
    write: async fields => {
      // PRETOTYPE: a comment keeps its writer's group too, for "My group" to mean it
      await writeComment(doFetch, path, fields.kind === "issue" ? { ...myGroup ? { group: myGroup } : {},
        nature: defaultNature(consulting), ...fields } : fields.kind === "comment" && myGroup
        ? { group: myGroup, ...fields } : fields);
      // A new note of a kind the reviewer hides shows that kind again, rather than vanishing as it is added
      const written = WRITTEN.find(kind => kind === fields.kind);
      if (written) {
        setShown(current => current.has(written) ? current : storeKinds(new Set([ ...current, written ])));
      }
      // PRETOTYPE: an issue is the review's, so one written beside the notes is shown where the review lists it
      if (fields.kind === "issue" && sideTab === "notes" && !narrow && typeof fields.text === "string") {
        setSideTab("review");
        setPendingIssue({ text: fields.text, at: Date.now() });
      }
      load();
    },
    show: id => showNote.current?.(id),
  }), [ doFetch, path, load, myGroup, consulting, sideTab, narrow, setSideTab ]);
  // PRETOTYPE: the page beside the Letter of Review shows what issues are made of, and only issues are written on it
  const lettering = letterMode;
  // PRETOTYPE: a draft started by selecting text opens among the notes, which the review tab or a folded panel
  // would hide: bring the notes out, and flash the editor in full view, as it opens off to the side of where the
  // eye is
  useEffect(() => {
    if ((mark.id === "draft" || belowMark.id === "draft") && !lettering) {
      setSideTab("notes");
      setSideOpen(true);
      pulseWhenThere(() => document.querySelector<HTMLElement>("[data-note='draft']"), "nearest");
    }
  }, [ mark.id, belowMark.id, lettering, setSideTab, setSideOpen ]);
  // PRETOTYPE: an older version is only read, nothing written in it
  const pageActions = useMemo(() => (viewed ? { ...actions, readOnly: true }
    : lettering ? { ...actions, kinds: LETTER_WRITTEN, unhighlighted: true } : actions),
  [ actions, viewed, lettering ]);
  // PRETOTYPE: a form's questions with their answers in the version being read
  const answered = (items: FormItem[]): FormItem[] => seen && viewed ? withValues(items, seen) : items;

  const questionLabel = useCallback((question: string | undefined, extracted: string | undefined) => {
    const asked = requirements.filter(isFormRequirement).flatMap(one => questions(one.items))
      .find(one => one.path === question);
    const form = requirements.filter(isFormRequirement)
      .find(one => questions(one.items).some(each => each.path === question))?.label;
    return { text: asked?.text ?? "", answer: asked && extracted !== undefined
      ? answerText(asked, extracted.split(";").map(one => one.trim())) : undefined,
    given: asked ? answerText(asked, asked.value) : undefined, form };
  }, [ requirements ]);

  const toggleKind = (kind: NoteKind) => setShown(current => {
    const next = new Set(current);
    if (next.has(kind)) {
      next.delete(kind);
    } else {
      next.add(kind);
    }
    return storeKinds(next);
  });

  // Closing either part leaves the other alone, as it was
  const close = (pane: Pane) => {
    if (pane === "top" && bottom) {
      setSelected(bottom.name);
      setMark(belowMark);
    }
    setBelow(undefined);
    setBelowMark({});
    setActive("top");
  };
  const openBelow = (to: string) => {
    const requirement = formNames.has(to) ? SUBMISSION_FORM : to;
    if (requirement !== top?.name) {
      setBelow(requirement);
      setBelowMark({});
      setActive("bottom");
    }
  };

  // Going to a part: where it is shown already, that part is worked in; otherwise it takes the place of the one
  // being worked in, or, following a link from one part to another, opens in the other place, to compare them
  // PRETOTYPE: as the Submission form scrolls, the form being read is the one whose start the reader last passed, or
  // the last at the end: marked in the contents, its notes the ones listed beside the page
  useEffect(() => {
    let ticking = 0;
    const spy = () => {
      ticking = 0;
      const parts = Array.from(document.querySelectorAll<HTMLElement>("[data-form-part]"));
      if (parts.length === 0 || formPartHeld.current) {
        return;
      }
      const scroller = parts[0].closest<HTMLElement>("[data-form-scroller]");
      const scrolls = scroller !== null && scroller.scrollHeight > scroller.clientHeight;
      const atEnd = scrolls ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
        : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const line = (scrolls ? scroller.getBoundingClientRect().top
        : document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 120;
      const read = atEnd ? parts.at(-1)
        : parts.filter(one => one.getBoundingClientRect().top <= line).at(-1) ?? parts[0];
      setFormPart(read?.dataset.formPart);
    };
    const onScroll = () => {
      ticking ||= requestAnimationFrame(spy);
    };
    // What the reader does to scroll, which a page scrolling itself does not
    const reading = () => {
      formPartHeld.current = false;
    };
    const touches = [ "wheel", "touchstart", "keydown", "pointerdown" ] as const;
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    touches.forEach(one => window.addEventListener(one, reading, { capture: true, passive: true }));
    ticking = requestAnimationFrame(spy);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      touches.forEach(one => window.removeEventListener(one, reading, { capture: true }));
      cancelAnimationFrame(ticking);
    };
  }, [ top?.name, bottom?.name, focused, narrow ]);
  // PRETOTYPE: a form goes to its place in the Submission form, and to the top of it unless a question is asked for
  const go = (to: string, focus?: { id?: string; page?: number; question?: string }, beside = false) => {
    const formPartAskedFor = formNames.has(to) ? to : undefined;
    const requirement = formPartAskedFor ? SUBMISSION_FORM : to;
    const shownIn: Pane | undefined = top?.name === requirement ? "top"
      : bottom?.name === requirement ? "bottom" : undefined;
    const pane: Pane = shownIn ?? (beside && !narrow ? (active === "top" ? "bottom" : "top") : active);
    if (pane === "top") {
      setSelected(requirement);
      setMark({ id: focus?.id, page: focus?.page });
    } else {
      setBelow(requirement);
      setBelowMark({ id: focus?.id, page: focus?.page });
    }
    setActive(pane);
    if (focus?.question) {
      const target = focus.question;
      setTimeout(() => document.getElementById(`question-${target}`)?.scrollIntoView({ behavior: "smooth" }), 50);
    } else if (formPartAskedFor) {
      setFormPart(formPartAskedFor);
      setTimeout(() => document.getElementById(`form-part-${formPartAskedFor}`)
        ?.scrollIntoView({ behavior: shownIn ? "smooth" : "auto" }), 50);
    } else if (!shownIn) {
      window.scrollTo({ top: 0 });
      (document.querySelector(`[data-pane="${pane}"] [data-form-scroller]`)
        ?? document.querySelector("[data-form-scroller]"))?.scrollTo({ top: 0 });
    }
  };

  // What "Show where" leads to is shown, whatever the filters hide, and pulses once there: a note's kind is shown
  // again, and a question outside the reviewer's focus brings the whole submission back
  const reveal = (note: ReviewNote, question?: string) => {
    setShown(kinds => kinds.has(note.kind) ? kinds : storeKinds(new Set([ ...kinds, note.kind ])));
    if (question && focused && !minePart(question)) {
      setFocused(false);
    }
    pulseWhenThere(() => {
      const card = document.querySelector<HTMLElement>(`[data-note="${CSS.escape(note.id)}"]`);
      return card?.closest<HTMLElement>("li") ?? card
        ?? (question ? document.getElementById(`question-${question}`) : null);
    });
  };

  // From a passage to the answer in the form it backs or contradicts: a contradiction selected among the form's notes,
  // and the answer outlined a moment, as "Show where" does
  const openAnswer = (note: ReviewNote) => {
    const question = note.question;
    if (question) {
      reveal(note, question);
      go(question.split("/")[0], { id: note.kind === "contradiction" ? note.id : undefined, question }, true);
    }
  };

  const openEvidence = (note: ReviewNote) => {
    const source = note.passage?.source;
    const document = [ ...data?.documents.entries() ?? [] ].find(([ , one ]) => one.uuid === source
      || one.versions.some(version => version.uuid === source))?.[0] ?? "protocol";
    reveal(note);
    go(document, { id: note.id, page: note.passage?.page }, true);
  };

  // The submission search, found in place as a browser finds in a page: where its terms occur in each requirement,
  // and the occurrence it is on. Forms are searched as they are typed, documents once their text is read.
  const terms = query.trim().length >= 2 ? query.trim() : "";
  const [ pageHits, setPageHits ] = useState<{ terms: string; counts: Map<string, number[]> }>();
  useEffect(() => {
    if (!terms || !data) {
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      void Promise.all([ ...data.documents.entries() ].map(async ([ name, document ]) =>
        [ name, pageCounts(await documentText(doFetch, document.url), terms) ] as const))
        .then(all => current && setPageHits({ terms, counts: new Map(all) }));
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [ terms, data, doFetch ]);
  const formHits = useMemo(() => new Map(terms ? listed.filter(isFormRequirement)
    .map(one => [ one.name, formMatches(one.items, terms, question => answerTo(one.items, question)) ]) : []),
  [ terms, listed ]);
  const documentHits = pageHits?.terms === terms ? pageHits.counts : undefined;
  // How many times a requirement has the terms: undefined while not searching, or while its text is still read
  const hitCount = (requirement: Requirement): number | undefined => !terms ? undefined
    : isFormRequirement(requirement) ? formHits.get(requirement.name)?.length ?? 0
      : documentHits?.get(requirement.name)?.reduce((sum, one) => sum + one, 0);
  const [ formAt, setFormAt ] = useState<{ terms: string; requirement: string; index: number }>();
  const [ documentStep, setDocumentStep ] = useState({ step: 0, previous: false });
  const [ documentFound, setDocumentFound ] = useState<DocumentSearch>();
  const activeHit = formAt?.terms === terms && formAt.requirement === current?.name
    ? formHits.get(formAt.requirement)?.[formAt.index] : undefined;
  const searchContext = useMemo(() => ({ terms, active: activeHit }), [ terms, activeHit ]);
  // The occurrence the search is on, brought into view
  useEffect(() => {
    if (activeHit) {
      document.querySelector("[data-search-current]")?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [ activeHit ]);

  // Typing looks from where the reviewer is: the first question still in view on a form, the page shown on a
  // document. It never takes them to another requirement; the counts in the contents say where else to look.
  const typeQuery = (next: string) => {
    setQuery(next);
    const nextTerms = next.trim().length >= 2 ? next.trim() : "";
    if (!nextTerms || !current || !isFormRequirement(current)) {
      return;
    }
    const matches = formMatches(current.items, nextTerms, question => answerTo(current.items, question));
    const asked = questions(current.items).map(question => question.path);
    const top = (document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 8;
    const inView = asked.findIndex(question =>
      (document.getElementById(`question-${question}`)?.getBoundingClientRect().bottom ?? 0) > top);
    const from = matches.findIndex(match => asked.indexOf(match.question) >= Math.max(inView, 0));
    setFormAt(matches.length > 0 ? { terms: nextTerms, requirement: current.name, index: Math.max(from, 0) }
      : undefined);
  };

  const counts = listed.map(one => hitCount(one) ?? 0);
  const total = counts.reduce((sum, one) => sum + one, 0);
  const at = current ? listed.indexOf(current) : -1;
  const here = at >= 0 ? counts[at] : 0;
  const local = !current || here === 0 ? undefined
    : isFormRequirement(current) ? (activeHit && formAt ? formAt.index + 1 : undefined)
      : documentFound?.outcome === "found" && documentFound.current > 0 ? Math.min(documentFound.current, here)
        : undefined;
  const position = local === undefined ? undefined : counts.slice(0, at).reduce((sum, one) => sum + one, 0) + local;

  // Into a requirement with occurrences, at its first one, or its last when going back
  const enter = (requirement: Requirement, fromEnd: boolean) => {
    const count = hitCount(requirement) ?? 0;
    if (isFormRequirement(requirement)) {
      go(requirement.name);
      setFormAt({ terms, requirement: requirement.name, index: fromEnd ? count - 1 : 0 });
      return;
    }
    const perPage = documentHits?.get(requirement.name) ?? [];
    const page = (fromEnd ? perPage.findLastIndex(one => one > 0) : perPage.findIndex(one => one > 0)) + 1;
    setDocumentFound(undefined);
    go(requirement.name, { page: page > 0 ? page : undefined });
  };
  // The next occurrence, or the previous: in the requirement shown while it has more, then in the next one that has
  // any, round to the first
  const step = (previous: boolean) => {
    if (!terms || !current || total === 0) {
      return;
    }
    if (here > 0 && isFormRequirement(current)) {
      const index = activeHit && formAt ? formAt.index + (previous ? -1 : 1) : (previous ? here - 1 : 0);
      if (index >= 0 && index < here) {
        setFormAt({ terms, requirement: current.name, index });
        return;
      }
    } else if (here > 0 && documentFound?.outcome === "found"
      && (previous ? documentFound.current > 1 : documentFound.current < documentFound.total)) {
      setDocumentStep(last => ({ step: last.step + 1, previous }));
      return;
    }
    for (let away = 1; away <= listed.length; away++) {
      const next = (at + (previous ? -away : away) + listed.length * 2) % listed.length;
      if (counts[next] > 0) {
        enter(listed[next], previous);
        return;
      }
    }
  };

  const search = (inBar: boolean) => (
    <SubmissionSearch
      query={query} inBar={inBar} onQuery={typeQuery} onStep={step}
      position={position} total={terms ? total : undefined}
      reading={Boolean(terms) && documentHits === undefined && (data?.documents.size ?? 0) > 0}
    />
  );

  // PRETOTYPE: on a submission answered since it was sent back, which version is read, by the day it came back
  const backAt = loaded && sentBack ? resubmittedAt(loaded.submission) : undefined;
  // PRETOTYPE: a newer version that came in after another group sent the submission back, while the reviewer's own
  // review started on the earlier one
  const lastKept = versions.at(-1);
  const newerSince = lastKept && backAt && !myGroups.includes(lastKept.group)
    && Date.parse(backAt) > Date.parse(lastKept.at) ? { at: backAt, sentBack: lastKept.at, group: lastKept.group }
    : undefined;
  const version = backAt && sentBack && Date.parse(backAt) > Date.parse(sentBack.at)
    ? `Version of ${shortDate(backAt)}` : undefined;
  // PRETOTYPE: the versions the reviewer can read, newest first: the latest, then each kept as it was sent back
  // named by their day, and by their time too where two share a day, as when sent back and answered the same day
  const days = [ backAt, ...versions.map(one => one.at) ].filter(Boolean).map(at => shortDate(at ?? ""));
  const versionName = (at: string) => `Version of ${shortDate(at)}${days.filter(day => day === shortDate(at)).length > 1
    ? `, ${new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}`;
  const versionList: SubmissionVersion[] = version && backAt ? [ { label: versionName(backAt),
    detail: "The latest, being reviewed" },
  ...[ ...versions ].reverse().map(one => ({ id: one.path, label: versionName(one.at),
    detail: `As ${groupLabels.get(one.group) ?? "a reviewer group"} sent it back` })) ] : [];
  const versionMenu = versionList.length > 1
    ? <VersionMenu versions={versionList} viewing={viewed?.path} onView={setViewing} /> : undefined;
  // PRETOTYPE: whether what changed since is shown is chosen on each part, a document in its viewer's menu and a form
  // by a switch beside its title, for the whole submission
  const comparable = Boolean(sentBack && kept && version && !viewed);
  // search beside them on wide screens
  const header = loaded?.submission;
  // PRETOTYPE: the clock is the whole submission's, so once the reader's group has approved or turned it down, the time
  // left is no longer theirs to count, the approval chip saying why
  const decidedForGood = data?.decided?.outcome === "approved" || data?.decided?.outcome === "rejected";
  // PRETOTYPE: the reader's group's approval, whose own clock the review counts down
  const myApproval = loaded?.approvals.find(one => myGroups.includes(text(one.approverGroup)))?.["@name"] as
    string | undefined;
  usePublishedPageContext(header && {
    title: text(header.title),
    short: text(header.identifier),
    // The version before the person, whose name gives way first where the bar is short
    details: text(header.pi),
    version: versionMenu,
    // PRETOTYPE: and what each reviewer group has approved, or, consulting, finished reviewing
    badges: <><TagChip tags={header.tags} category="lifecycle" /><TagChip tags={header.tags} category="priority" />
      <TagChip tags={header.tags} category="approval" /></>,
    end: decidedForGood ? undefined
      : <Countdown {...clockOf(header, myApproval)} variant="caption" />,
    tools: <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
      {search(true)}<TourButton onClick={startTour} />
    </Stack>,
    workspace: true,
  });

  // What an issue is about, as the study team would recognize it: the question or the document
  const about = (note: ReviewNote): string => {
    const part = note.subjects.map(subject => data?.partOf.get(subject)).find(Boolean);
    if (!part) {
      return "";
    }
    const asked = requirements.filter(isFormRequirement).flatMap(one => questions(one.items))
      .find(one => one.path === part);
    return asked?.text ?? requirements.find(one => one.name === part)?.label ?? "";
  };

  // Where a note was written: of the passage it quotes and the answers and documents it is about, one already shown,
  // the one being worked in first, or else the passage, which then takes the place of the part being worked in
  const openIssue = (note: ReviewNote) => {
    const places = [ note.passage?.source, ...note.subjects ].map(uuid => uuid && data?.partOf.get(uuid))
      .filter((part): part is string => Boolean(part));
    const requirementOf = (part: string) => data?.documents.has(part) ? part : part.split("/")[0];
    const panes = active === "top" ? [ top, bottom ] : [ bottom, top ];
    const part = panes.map(pane => places.find(one => requirementOf(one) === pane?.name)).find(Boolean)
      ?? places.at(0);
    if (!part) {
      return;
    }
    if (note.done) {
      setPeek(note.id);
    }
    if (data?.documents.has(part)) {
      reveal(note);
      go(part, { id: note.id, page: note.passage?.page });
    } else {
      reveal(note, part);
      go(part.split("/")[0], { id: note.id, question: part });
    }
  };
  // From an issue to the note it was made of, and back
  useEffect(() => {
    showNote.current = (id: string) => {
      const note = data?.notes.find(one => one.id === id);
      if (note) {
        openIssue(note);
      }
    };
  });

  // The reviewer's own review task: the open one their groups perform
  const myTaskNode = (): Node | undefined => {
    const instances = loaded?.submission["wf:instances"];
    for (const instance of Object.values(typeof instances === "object" && instances ? instances : {})) {
      for (const task of Object.values(typeof instance === "object" && instance ? instance as Node : {})) {
        const node = typeof task === "object" && task ? task as Node : undefined;
        const performers = Array.isArray(node?.performers) ? node.performers.map(String) : [];
        if (node?.["jcr:primaryType"] === "wf:TaskInstance" && [ "created", "active" ].includes(text(node.status))
          && performers.some(one => myGroups.includes(one))) {
          return node;
        }
      }
    }
    return undefined;
  };
  const myTask = (): string | undefined => text(myTaskNode()?.["@path"]) || undefined;
  // Completes the reviewer's task with a decision, through the workflow
  const decide = async (outcome: string, note?: string, fields: Record<string, string | string[]> = {}) => {
    const task = myTask();
    if (!task) {
      throw new Error("Your review is not waiting on a decision now.");
    }
    const body = new FormData();
    body.append("outcome", outcome);
    if (note) {
      body.append("outcomeNote", note);
    }
    for (const [ name, value ] of Object.entries(fields)) {
      (Array.isArray(value) ? value : [ value ]).forEach(one => body.append(name, one));
    }
    const response = await doFetch(`${task}.json`, { method: "POST", body });
    if (!response.ok) {
      throw new Error(`That could not be done (${response.status})`);
    }
    load();
  };
  // PRETOTYPE: what the reviewer added after the points went with this letter; the next round's starts without it
  const sendLetter = async (letter: string) => {
    await decide("changes-requested", letter);
    if (data?.letterRemarks) {
      await actions.write({ letterRemarks: "" });
    }
  };
  // The reviewer's group, as its approval calls it
  const myGroupLabel = (loaded?.form.requirements ?? []).filter(isApprovalRequirement)
    .find(one => myGroups.includes(one.approverGroup))?.label ?? "";

  if (error) {
    return <LoadError title="This submission could not be loaded" message={error} onRetry={retry} />;
  }
  if (!loaded || !data || !me) {
    return <LoadingOverlay open message="Loading the submission" />;
  }
  const submission = loaded.submission;
  // The reviewer's own issues: what their panel lists, and what their letter and escalation are made of
  // PRETOTYPE: the issues of the reviewer's group, theirs and their colleagues', which the group's letter is drawn from
  const myIssues = data.notes.filter(note => note.kind === "issue");
  // The review, risk by risk: the AI's read and open concerns, the reviewer's issues, and whether considered
  const asked = requirements.filter(isFormRequirement).flatMap(one => questions(one.items));
  // The answers a risk draws on that the protocol contradicts, by what was read from it
  const mismatchesOf = (topic: Topic): Mismatch[] => asked.filter(question => topic.sources.includes(question.path))
    .flatMap(question => {
      const evidence = data.notes.find(note => note.kind === "contradiction" && !note.done
        && note.question === question.path);
      return evidence ? [ {
        question: question.text, answer: answerText(question, question.value),
        protocol: answerText(question, evidence.extracted?.split(";").map(one => one.trim()) ?? []), evidence,
      } ] : [];
    });
  const risks: RiskReview[] = reviewerTopics.mine.map(topic => ({
    topic, assessment: data.assessments.get(topic.path),
    aiOpen: data.notes.filter(note => note.kind === "aiIssue" && !note.done && note.topicPath === topic.path),
    aiSettled: data.settledAi.filter(note => note.topicPath === topic.path),
    mismatches: mismatchesOf(topic),
    issues: myIssues.filter(note => note.topicPath === topic.path),
    considered: data.considered.has(topic.path),
  }));
  const unfiled = myIssues.filter(note => !reviewerTopics.mine.some(topic => topic.path === note.topicPath));
  // The issue just written beside the notes, once read back, opened where the review lists it
  if (pendingIssue) {
    const made = myIssues.filter(note => note.text === pendingIssue.text).at(-1);
    if (made) {
      setPendingIssue(undefined);
      setRevealed({ id: made.id, at: pendingIssue.at });
    }
  }
  // PRETOTYPE: while the review is open, the page marks only what it lists, and a mark followed leads there; beside
  // the Letter of Review, the reviewer's open issues and what is open that can become one, and the other groups' issues
  const reviewing = sideTab === "review" || lettering;
  const inReview = new Set((lettering ? data.notes.filter(note => !note.done && (note.kind === "issue" ? true
    : letterNotes && LETTER_MARKS.has(note.kind)))
    : [ ...risks.flatMap(risk => [ ...risk.aiOpen, ...risk.issues, ...risk.mismatches.map(one => one.evidence) ]),
      ...unfiled ]).map(note => note.id));
  const shownData = viewData ?? data;
  const searchedData = noteQuery.trim() ? { ...shownData, notes: shownData.notes.filter(noteFound) } : shownData;
  const pageData = reviewing ? { ...shownData, notes: shownData.notes.filter(note => inReview.has(note.id)) }
    : searchedData;
  const pageShown = lettering ? LETTER_MARKS : reviewing ? REVIEW_MARKS : showing;
  // On a phone, where the review is not beside the page, the page has it all
  const phoneShown = new Set([ ...showing, ...REVIEW_MARKS ]);
  // The contents count what the page marks
  const countedHere = (note: ReviewNote) => (reviewing ? inReview.has(note.id) : showing.has(note.kind)
    && noteFound(note));
  const follow = (id: string | undefined) => {
    if (reviewing && id) {
      setRevealed({ id, at: Date.now() });
    }
    // PRETOTYPE: a note chosen on the Submission form says which form is read, until the reader scrolls: its question
    // is brought to the middle of the page, which may leave that form's heading below where the scroll would tell it
    const note = id === undefined ? undefined : data.notes.find(one => one.id === id);
    const form = note?.subjects.map(subject => data.partOf.get(subject)?.split("/")[0]).find(one => formNames.has(one ?? ""));
    if (form) {
      formPartHeld.current = true;
      setFormPart(form);
    }
  };
  const wholeKinds = WHOLE_KINDS.filter(kind => shown.has(kind));
  // What other reviewers raised, by group, and how much of it on what this reviewer also reviews
  const othersRaised: OthersRaised[] = [ ...Map.groupBy(data.notes.filter(note => note.kind === "otherIssue"),
    note => groupLabels.get(note.group ?? "") ?? "Another group") ].map(([ group, raised ]) => ({
    group, count: raised.length,
    shared: raised.filter(note => note.subjects.some(subject => minePart(data.partOf.get(subject) ?? ""))).length,
  }));
  // What the reviewer can do from their review
  const doing: ReviewDoing = {
    actions: pageActions,
    // On a narrow screen, the review is shown instead of the page, so going to where something was raised leaves it
    open: note => {
      if (narrow) {
        setSideTab("notes");
      }
      openIssue(note);
    },
    consider: (topic, considered) => actions.write(considered ? { consider: topic } : { unconsider: topic }),
    makeIssue: (note, said, severity, topic, nature, citation) =>
      raiseAsIssue(actions.write, note, said, severity, topic, nature, citation),
    dismiss: note => actions.write({ dismiss: note.id }),
    undismiss: note => actions.write({ undismiss: note.id }),
    defaultNature: defaultNature(consulting),
    addIssue: (topic, said, severity, nature, from) => actions.write({ kind: "issue", text: said,
      ...severity ? { severity } : {}, ...topic ? { topic } : {}, ...nature ? { nature } : {},
      ...from?.citation ? { citation: from.citation } : {}, ...from?.standard ? { standard: from.standard } : {} }),
    editIssue: (note, said, severity, topic, nature, citation) => actions.write({ edit: note.id, text: said,
      ...severity ? { severity } : {}, ...topic !== undefined ? { topic } : {}, ...nature ? { nature } : {},
      ...citation !== undefined ? { citation } : {} }),
    removeIssue: note => actions.write({ remove: note.id }),
    reply: (note, said) => actions.write({ replyTo: note.id, text: said }),
    editReply: (reply, said) => actions.write({ edit: reply, text: said }),
    removeReply: reply => actions.write({ remove: reply }),
    // A group's issues among the notes beside the page: the first on a passage or an answer, as a mark followed, or
    // else those on the whole submission
    showOthers: group => {
      setShown(kinds => storeKinds(new Set([ ...kinds, "otherIssue" ])));
      if (reviewFull) {
        spreadReview(false);
      }
      setSideTab("notes");
      const theirs = data.notes.filter(note => note.kind === "otherIssue"
        && (groupLabels.get(note.group ?? "") ?? "Another group") === group);
      const placed = theirs.find(note => note.subjects.length > 0 || note.passage);
      if (placed) {
        openIssue(placed);
      } else if (theirs[0]) {
        setWholeOpened(count => count + 1);
        pulseWhenThere(() => document.querySelector<HTMLElement>(`[data-note="${CSS.escape(theirs[0].id)}"]`),
          "nearest");
      }
    },
  };
  const waiting = myTask() !== undefined;
  // A suggestion can go with an approval; anything more serious needs changes first
  // Resolved issues are asked no more: the letter, the escalation and what holds Approve back are the open ones
  const openIssues = myIssues.filter(note => !note.done);
  // PRETOTYPE: what holds approving back is a change still required; a suggestion goes with the approval; a question
  // does not hold it back, but one never sent is said
  const blocking = openIssues.filter(note => note.nature === "required-change");
  const suggestions = openIssues.filter(note => note.nature === "suggestion");
  const unsentQuestions = openIssues.filter(note => note.nature === "question" && !note.sent);
  const toAsk = myIssues.filter(askable);
  const letterInput = { title: text(submission.title), identifier: text(submission.identifier),
    remarks: data.letterRemarks,
    // PRETOTYPE: a question already asked of the study team is answered there, not in the letter
    pi: text(submission.pi), about, issues: sentIssuesOf(openIssues),
    risks: reviewerTopics.mine.map(topic => ({ path: topic.path, label: topic.label })),
    // The letter says "the … review", which some groups' names already end with
    reviewer: myName, group: myGroupLabel.toLowerCase().replace(/ review$/, ""),
    template: text(loaded.approvals.find(one => myGroups.includes(text(one.approverGroup)))?.letterTemplate)
      || undefined,
    sectionOf: (issue: ReviewNote) => [ ...loaded.letterSections ]
      .find(([ name ]) => {
        const document = data.documents.get(name);
        return document && [ document.uuid, ...document.versions.map(one => one.uuid) ]
          .some(uuid => issue.subjects.includes(uuid));
      })?.[1] ?? (issue.topicPath ? topics.get(issue.topicPath)?.letterSection : undefined) };
  // The letter asking for changes, as the reviewer's open issues say it now
  const letter = draftLetter(letterInput);
  // What the reviewer last decided, said once it is with someone else, or when it comes back after changes
  const decidedOn = data.decided
    && new Date(data.decided.at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  // PRETOTYPE: the REB writes a letter asking for changes; the other groups write to the study team with their
  // questions and changes, in an email from the platform; a group consulting for the approving ones finishes its
  // review rather than approving
  const lettered = letterInput.template !== undefined;
  // PRETOTYPE: the group's issues go to the study team together, any of them left out or a colleague's reworded
  const together = lettered || Boolean(myGroup);
  // PRETOTYPE: what the REB's approval approves, as it approves documents rather than the submission: the documents the
  // schema says its approval approves, such as the protocol and the consent form, in the submission's order, each in
  // its latest version, and the letter saying so, with the reviewer's suggestions
  const myApprovals = loaded.approvals.filter(one => myGroups.includes(text(one.approverGroup)))
    .map(one => text(one["@name"]));
  const approvedDocuments: ApprovedDocument[] = requirements
    .filter(one => loaded.approvedBy.get(one.name)?.some(approval => myApprovals.includes(approval)))
    .flatMap(requirement => {
      const document = data.documents.get(requirement.name);
      const latest = document?.versions.at(-1);
      return document && latest ? [ { uuid: latest.uuid, label: requirement.label, file: document.title,
        version: latest.number, date: latest.created } ] : [];
    });
  const decision = lettered
    ? decisionLetter({ ...letterInput, ...chairOf ? { reviewer: ownName, signedAs: "Chair, Research Ethics Board" } : {},
      issues: suggestions, documents: approvedDocuments, validUntil }) : undefined;
  const wrote = lettered ? "You requested changes" : "You wrote to the study team";
  // PRETOTYPE: the REB coordinator sends their review to the REB Chair, who alone decides it: sends their letter,
  // approves, or returns it to them
  const viaChair = lettered && !chairOf;
  const recommendsApproval = data.recommends === "approved";
  const shortDay = (at: string) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const coordinator = firstName(myName);
  const decided = data.withChair && !chairOf ? `${recommendsApproval ? "You recommended approval to the Chair"
    : "You sent your letter to the Chair"} on ${shortDay(data.withChair)}. It's with them now.`
    : !data.decided ? undefined
      : data.decided.outcome === "approved"
        ? `${consulting ? "You finished your review" : lettered ? "The Chair approved this" : "You approved this"} on `
          + `${decidedOn}.`
        : data.decided.outcome === "rejected" ? `You rejected this on ${decidedOn}.`
          : waiting ? `${wrote} on ${decidedOn}, and the study team has answered.`
            : `${wrote} on ${decidedOn}. It's with the study team now.`;
  const email = issuesEmail({ review: myGroupLabel, identifier: text(submission.identifier),
    title: text(submission.title), pi: text(submission.pi), issues: sentIssuesOf(openIssues), about });
  const lastLetter = data.letters.at(-1);
  const reviewActions = {
    waiting,
    decided: chairOf ? undefined : !waiting || data.decided?.outcome === "changes-requested" || data.withChair
      ? decided : undefined,
    outcome: data.decided?.outcome,
    readLetter: lastLetter ? () => setDialog("sentLetter") : undefined,
    // PRETOTYPE: the REB's Letter of Review, decided in its own mode, opened from here: drafted while the coordinator
    // can send it, or else opened to read, as for the Chair, who decides only there; another group asks for changes
    // in an email that sends the study back, shown before it is sent
    letter: lettered ? { label: !chairOf && waiting && !data.withChair ? "Draft Letter of Review"
      : "Open Letter of Review", issues: letter.sections.flatMap(section => section.points).length,
    onOpen: openLetter } : undefined,
    send: lettered ? undefined : () => setDialog("changes"),
    sendLabel: chairOf ? "Send to the study team" : "Request changes",
    // PRETOTYPE: questions asked of the study team while the study stays in review, by the reviewer whose they are,
    // chosen among their open questions not yet asked
    ask: chairOf ? undefined : () => {
      setAsking(toAsk);
      setAskChosen(new Set(toAsk.map(note => note.id)));
    },
    askBlocked: toAsk.length === 0 ? "There are no open questions to send" : undefined,
    sendBlocked: sentIssuesOf(openIssues).length === 0 ? "There are no open issues to send" : undefined,
    approveLabel: consulting ? "Finish my review" : viaChair ? "Recommend approval" : "Approve",
    approve: chairOf ? undefined : () => setDialog(viaChair ? "recommend" : "approve"),
    approveBlocked: chairOf ? (blocking.length > 0 ? `${blocking.length === 1 ? "A required change is"
      : `${blocking.length} required changes are`} still open in ${coordinator}'s review` : undefined)
      : data.withChair ? "Your review is with the Chair"
        : !waiting ? "Your review is not waiting on a decision now"
          : blocking.length > 0
            ? `${lettered ? "Send your Letter of Review for" : "Send the study team"} your ${blocking.length === 1
              ? "required change" : `${blocking.length} required changes`} first`
            : undefined,
    // PRETOTYPE: decided on the latest version only; the Chair, a reviewer to read the REB's reviews, decides nothing
    // but the letters sent to them
    blocked: viewed ? "Go back to the latest version to decide"
      : myGroups.includes(CHAIR_GROUP) && !chairOf ? "As the Chair, you check the letters sent to you" : undefined,
  };
  // What is still open in the review, said before approving
  const unconsidered = risks.filter(risk => !risk.considered).length;
  const aiOpen = risks.reduce((sum, risk) => sum + risk.aiOpen.length, 0);
  const contradicted = new Set(risks.flatMap(risk => risk.mismatches.map(one => one.question))).size;
  // The title of the page being read, heading the form's or the document's own column, beside its notes
  // PRETOTYPE: beside a form's title, whether what changed in its answers since the submission was sent back is shown,
  // for every part, as a document's viewer menu also chooses; only on a form with answers that changed
  const changesSwitch = (requirement: Requirement) => {
    const many = comparable && isFormRequirement(requirement)
      ? questions(requirement.items).filter(question => changed.has(question.path)).length : 0;
    return many > 0 && (
      <FormControlLabel
        label={`Show ${many === 1 ? "1 change" : `${many} changes`}`}
        control={<Switch size="small" checked={showChanges} onChange={event => setShowChanges(event.target.checked)} />}
        sx={{ mr: 0, flexShrink: 0, "& .MuiFormControlLabel-label": { typography: "body2" } }}
      />
    );
  };
  const withChangesSwitch = (requirement: Requirement, heading: ReactNode) => {
    const control = changesSwitch(requirement);
    return control ? (
      <Stack direction="row" sx={{ alignItems: "center", gap: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>{heading}</Box>
        {control}
      </Stack>
    ) : heading;
  };
  // How wide the notes are, as far as the panel has room for them beside a part
  const letterShown = workWidth === undefined ? letterWidth
    : Math.max(LETTER_LEAST, Math.min(letterWidth, workWidth - PAGE_LEAST));
  const notesShown = workWidth === undefined ? notesWidth
    : Math.max(NOTES_LEAST, Math.min(notesWidth, workWidth - PAGE_LEAST));
  // A part of the submission, one of the two when a second is open: its title, with a button closing it then, and the
  // form or document; the one being worked in lists its notes, and, of two, is marked down its side
  // PRETOTYPE: the submission package is the one document offered for download, under the submission's number
  const packageDownload = (requirement: Requirement) => (requirement.name === PACKAGE
    ? `${text(submission.identifier)} submission package.pdf` : undefined);
  // PRETOTYPE: a part's title; the Submission form's says the form being read after it, quieter, easing in as it
  // changes, the form's own heading having scrolled away
  const partTitle = (requirement: Requirement) => {
    const reading = requirement.name === SUBMISSION_FORM ? formParts.find(one => one.name === formPart) : undefined;
    return (
      <>
        <PartIcon requirement={requirement} sx={{ fontSize: "1.15rem", verticalAlign: "-0.1em", mr: 1 }} />
        {requirement.label}
        {reading && (
          <Box key={reading.name} component="span" sx={{ color: "text.secondary", fontWeight: "fontWeightRegular",
            "@keyframes formPartIn": { from: { opacity: 0, transform: "translateY(4px)" }, to: { opacity: 1 } },
            display: "inline-block", animation: "formPartIn 200ms ease-out" }}>
            <Box component="span" aria-hidden sx={{ mx: 1 }}>›</Box>
            {reading.label}
          </Box>
        )}
      </>
    );
  };
  const part = (pane: Pane, requirement: Requirement) => {
    const isActive = active === pane;
    const paneMark = pane === "top" ? mark : belowMark;
    const setPaneMark = pane === "top" ? setMark : setBelowMark;
    // Alone, a part is headed by its title; of two, each has a title bar, as a dialog has, with the button closing it
    // in its corner. The one whose notes are listed is ringed, its bar on their tint and its title bold in its colour;
    // the other's title stays as readable, only not bold
    const title = withChangesSwitch(requirement,
      <Typography variant="h6" component="h2" sx={{ mb: 0.5 }}>{partTitle(requirement)}</Typography>);
    const bar = bottom && (
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, pl: 2, pr: 1, py: 0.5, flexShrink: 0,
        borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Typography variant="h6" component="h2"
          sx={{ flex: 1, minWidth: 0, ...isActive ? { color: "primary.main" } : { fontWeight: "fontWeightRegular" } }}>
          {partTitle(requirement)}
        </Typography>
        {changesSwitch(requirement)}
        {/* A document's button writing about it as a whole, which it puts here */}
        <Box ref={writeSlotRefs[pane]} sx={{ display: "flex" }} />
        <Tooltip title="Close" disableInteractive>
          <IconButton aria-label={`Close ${requirement.label}`} onClick={() => close(pane)}>
            <CloseOutlined />
          </IconButton>
        </Tooltip>
      </Stack>
    );
    const heading = bar ? undefined : title;
    const document = isDocumentRequirement(requirement) ? seen?.documents.get(requirement.name) : undefined;
    return (
      <Box
        data-pane={pane} onPointerDownCapture={() => setActive(pane)} onFocusCapture={() => setActive(pane)}
        sx={{ flex: bottom ? `${pane === "top" ? splitAt : 1 - splitAt} 1 0` : "1 1 0", minHeight: 0,
          display: "flex", flexDirection: "column", position: "relative",
          // Of two, the one worked in ringed, drawn over what it holds, its scrollbars too
          ...bottom && isActive ? { "&::after": { content: "\"\"", position: "absolute", inset: 2, zIndex: 2,
            pointerEvents: "none", border: 2, borderColor: "primary.main", borderRadius: 1.5,
            // The room left outside it painted as the page, so nothing the part holds shows past it
            boxShadow: theme => `0 0 0 2px ${(theme.vars ?? theme).palette.background.paper}` } } : {} }}
      >
        {bar}
        {isFormRequirement(requirement) && (
          <Box sx={{ flex: 1, minHeight: 0 }}>
            <SearchContext.Provider value={searchContext}>
              <FormReview
                items={answered(requirement.items)} data={pageData} groups={focused ? othersGroups : groups}
                myGroups={myGroups} shown={pageShown} onEvidence={openEvidence} actions={pageActions}
                selected={paneMark.id} onSelect={id => {
                  setPaneMark(currentMark => ({ ...currentMark, id }));
                  follow(id);
                }}
                heading={heading} notesSlot={lettering ? undefined : isActive ? notesSlot : null}
                formLabel={requirement.label} stacked={lettering} listed={!lettering || letterNotes}
                parts={requirement.name === SUBMISSION_FORM} readPart={formPart}
              />
            </SearchContext.Provider>
          </Box>
        )}
        {document && (
          <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            <DocumentReview
              key={requirement.name}
              document={document} data={pageData} shown={pageShown} selected={paneMark.id}
              compareWith={comparing(document)} hideChanges={!showChanges}
              onHideChanges={hidden => setShowChanges(!hidden)}
              onChangeCount={count => countChanges(document.uuid, count)}
              onSelect={id => {
                setPaneMark(currentMark => ({ ...currentMark, id }));
                follow(id);
              }} page={paneMark.page}
              actions={pageActions} questionLabel={questionLabel}
              search={isActive ? { query: terms, ...documentStep } : QUIET_SEARCH}
              onSearch={isActive ? setDocumentFound : ignore}
              notesWidth={notesWidth} onNotesWidth={setNotesWidth} heading={heading ?? <Box />}
              onShowAnswer={openAnswer}
              notesSlot={lettering ? undefined : isActive ? notesSlot : null} stacked={lettering}
              listed={!lettering || letterNotes}
              writeSlot={bottom ? writeSlots[pane] : undefined}
              downloadName={packageDownload(requirement)}
              onClose={() => close(pane)}
            />
          </Box>
        )}
      </Box>
    );
  };
  const title = current && withChangesSwitch(current,
    <Typography variant="h6" component="h2" sx={{ mb: 0.5 }}>{partTitle(current)}</Typography>);
  const shownDocument = current ? seen?.documents.get(current.name) : undefined;

  const entrySx = contentsEntrySx;
  // The entry being read, pinned to the edge of the list it scrolled out by, apart from the list by a shadow and an
  // arrow pointing where it is, which a click scrolls back to; it stays the tab of the page
  const pinnedEntry = current && pinned && (
    <Box sx={theme => ({ position: "relative", zIndex: 1, boxShadow: theme.shadows[3] })}>
      <ListItemButton
        selected aria-label={`${current.label}, scroll the contents to it`}
        onClick={() => readEntry?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
        sx={theme => ({ ...entrySx(false)(theme), mb: 0, alignItems: "center" })}
      >
        <ListItemIcon sx={{ minWidth: ICON_ROOM }}><PartIcon requirement={current} sx={{ fontSize: "1rem" }} /></ListItemIcon>
        <ListItemText primary={<span className="requirement-name">{current.label}</span>}
          slotProps={{ primary: { variant: "body2" } }} sx={{ my: 0.25 }} />
        {pinned === "above"
          ? <ArrowUpwardOutlined fontSize="small" sx={{ color: "text.secondary", ml: 1 }} />
          : <ArrowDownwardOutlined fontSize="small" sx={{ color: "text.secondary", ml: 1 }} />}
      </ListItemButton>
    </Box>
  );
  // Which kinds of notes are shown, for the whole submission: the contents' counts, what the page marks, and the notes
  // listed. Each kind as the contents count it, on its tint with its icon, when shown; plain when not. Last, whether
  // what is done with is shown too, the same way, on a neutral tint, having no kind's.
  const toggleSx = (on: boolean, mark?: MarkKind) => (theme: Theme) => ({ display: "inline-flex", alignItems: "center",
    gap: 0.5, px: 0.75, py: 0.25, borderRadius: 1, typography: "caption", lineHeight: 1.6,
    ...!on ? { color: "text.secondary" } : mark ? { ...getPassageCardStyle(theme, mark, 0.5),
      color: `${mark}.main`, fontWeight: "fontWeightMedium" }
      : { bgcolor: "action.selected", color: "text.primary", fontWeight: "fontWeightMedium" },
    "&:hover": on && mark ? { backgroundImage: getPassageCardStyle(theme, mark, 0.8).backgroundImage }
      : { bgcolor: on ? "action.focus" : "action.hover" },
    "&.Mui-focusVisible": { outline: 2, outlineColor: "primary.main" } });
  const noteFilters = (
    <Stack direction="row" role="group" aria-label="Which notes to show, in the whole submission"
      sx={{ flexWrap: "wrap", gap: 0.5, flexShrink: 0,
        ...narrow ? {} : { px: 1.5, pt: 1.25, pb: 1, borderBottom: 1, borderColor: "divider" } }}>
      {FILTERS.filter(kind => !ALWAYS.includes(kind)).map(kind => {
        const info = kindInfo(kind);
        const on = shown.has(kind);
        return (
          <Tooltip key={kind} describeChild disableInteractive title={`${info.label}. ${COUNTED_ACROSS}`}>
            <ButtonBase aria-pressed={on} onClick={() => toggleKind(kind)} sx={toggleSx(on, info.mark)}>
              <NoteKindIcon kind={kind} sx={{ fontSize: "0.9rem", ...on ? {} : { opacity: 0.6 } }} />
              {/* As wide shown in bold as not, a hidden bold copy under it holding its room, so turning it on or off
                  moves nothing */}
              <Box component="span" data-label={`${SHORT_LABELS[kind] ?? info.label} (${kindCount(kind)})`}
                sx={{ display: "inline-flex", flexDirection: "column", "&::after": { content: "attr(data-label)",
                  fontWeight: "fontWeightMedium", height: 0, overflow: "hidden", visibility: "hidden" } }}>
                {SHORT_LABELS[kind] ?? info.label} ({kindCount(kind)})
              </Box>
            </ButtonBase>
          </Tooltip>
        );
      })}
      {/* PRETOTYPE: and what they say, as the review's cards are searched */}
      <TextField
        size="small" fullWidth value={noteQuery} onChange={event => setNoteQuery(event.target.value)}
        placeholder="Search the notes" sx={{ mt: 0.5 }}
        slotProps={{ htmlInput: { "aria-label": "Search the notes" }, input: {
          startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment>,
        } }}
      />
    </Stack>
  );
  // The notes done with on the part worked in, hidden unless the reviewer asks: said at the foot of its notes, where
  // they would be, and shown or hidden from there
  const resolvedHere = current ? notesOf(current, true).filter(note => note.done && showing.has(note.kind)).length : 0;
  const resolvedLine = (resolvedHere > 0 || showDone) && (
    <Typography variant="caption" sx={{ display: "block", color: "text.secondary", flexShrink: 0,
      ...narrow ? {} : { px: 1.5, py: 1, borderTop: 1, borderColor: "divider" } }}>
      {showDone ? "Showing notes resolved, dismissed or addressed by an issue. "
        : `${resolvedHere === 1 ? "1 resolved note" : `${resolvedHere} resolved notes`} hidden. `}
      <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }} onClick={() => setShowDone(!showDone)}>
        {showDone ? "Hide" : "Show"}
      </Link>
    </Typography>
  );

  // PRETOTYPE: the approvals a document's versions carry: who approved, which version, and until when
  const approvalsOf = (name: string) => (data.documents.get(name)?.versions ?? []).flatMap(version =>
    (version.approvals ?? []).map(approval => ({ requirement: approval.requirement, version: version.number,
      by: groupShortName(text(loaded.approvals.find(one => one["@name"] === approval.requirement)?.label)
        || approval.requirement),
      until: new Date(approval.validUntil).toLocaleDateString(undefined, { day: "numeric", month: "short",
        year: "numeric" }) })));


  // PRETOTYPE: the questions ticked to ask the study team, and asking them
  const askingChosen = asking?.filter(note => askChosen.has(note.id)) ?? [];
  const askChosenQuestions = async () => {
    if (askingChosen.length === 0) {
      throw new Error("Tick at least one question to ask");
    }
    await actions.write({ ask: askingChosen.map(note => note.id) });
    setAsking(undefined);
  };

  // What a decision leaves open in the review, said before it is made
  const stillOpen = (
    unconsidered + aiOpen + contradicted + unsentQuestions.length === 0 ? (
      <DialogContentText sx={{ mb: 1 }}>
        Every risk is marked as considered, and nothing the AI raised is still open.
      </DialogContentText>
    ) : (
      <>
        <DialogContentText>
          {chairOf ? `Still open in ${coordinator}'s review` : "Still open in your review"}
        </DialogContentText>
        <Box component="ul" sx={{ mt: 0.5, mb: 1, pl: 3, color: "text.secondary" }}>
          {unconsidered > 0 && (
            <li>{risks.length === 1 ? "Your risk isn't marked as considered."
              : `${unconsidered} of your ${risks.length} risks ${unconsidered === 1 ? "isn't" : "aren't"} `
                  + "marked as considered."}</li>
          )}
          {aiOpen > 0 && <li>{aiOpen === 1 ? "1 concern" : `${aiOpen} concerns`} the AI raised, not
            raised as issues or dismissed.</li>}
          {contradicted > 0 && <li>{contradicted === 1 ? "1 AI-found mismatch"
            : `${contradicted} AI-found mismatches`} between the answers and the protocol.</li>}
          {unsentQuestions.length > 0 && <li>{unsentQuestions.length === 1 ? "1 question"
            : `${unsentQuestions.length} questions`} you haven&apos;t sent to the study team.</li>}
        </Box>
      </>
    )
  );
  // PRETOTYPE: the REB's Letter of Review, read and sent in its own mode
  const letterWriting: LetterWriting | undefined = letterInput.template ? {
    draft: letter,
    // PRETOTYPE: the coordinator's letter goes to the Chair, who sends it to the study team, or approves what
    // was recommended for approval, sends the study to the board, or returns it
    sendLabel: !chairOf ? "Send to the Chair" : recommendsApproval ? "Approve" : "Send to the study team",
    send: () => setDialog(!chairOf ? "toChair" : recommendsApproval ? "approve" : "chairSend"),
    alternatives: chairOf ? [
      { label: `Return to ${coordinator}`, onClick: () => setDialog("chairReturn"),
        blocked: reviewActions.blocked },
      { label: "Send to the board", onClick: () => setDialog("board"), blocked: reviewActions.blocked },
    ] : undefined,
    sendBlocked: reviewActions.blocked ?? (data.withChair && !chairOf ? "Your review is with the Chair"
      : !waiting ? "Your review is not waiting on a decision now"
        : chairOf && recommendsApproval ? reviewActions.approveBlocked : reviewActions.sendBlocked),
    remarks: data.letterRemarks ?? "",
    onRemarks: chairOf ? undefined : remarks => actions.write({ letterRemarks: remarks }),
    replyLabel: chairOf ? `Comment for ${coordinator}` : undefined,
    removable: !chairOf,
    // PRETOTYPE: the group's issues left out of it, any of them put back from there
    leftOut: openIssues.filter(note => note.leftOutBy && !note.asked),
    description: chairOf ? `Drawn from ${coordinator}'s open issues. What you change in a point, ${coordinator} `
      + "sees as your change. To ask them to change something instead, comment on it, and return the letter."
      : undefined,
    notice: chairOf && data.withChair ? (
      <Alert severity="info">{recommendsApproval
        ? `${myName} recommends approving this study, and sent it to you on ${shortDay(data.withChair)}.`
        : `${myName} sent you this letter on ${shortDay(data.withChair)}.`}</Alert>
    ) : data.returned && !chairOf ? (
      <Alert severity="info">
        {`${returnedBy} returned your letter on ${shortDay(data.returned.at)}.`}
        {data.returned.note && (
          <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: "pre-wrap" }}>{data.returned.note}</Typography>
        )}
      </Alert>
    ) : undefined,
  } : undefined;
  const inLetter = letterMode && letterWriting !== undefined;
  const letterIssues = new Map([ ...risks.flatMap(one => one.issues), ...unfiled ].map(issue => [ issue.id, issue ]));
  // What the letter's mode was opened for done, it closes
  const leavingLetter = async (deciding: Promise<void>) => {
    await deciding;
    if (letterMode) {
      closeLetter();
    }
  };
  // With the reviewer's risks and the groups' names, which the issues written in it name, on a phone too
  const letterPane = letterWriting && (
    <GroupLabels.Provider value={groupLabels}>
      <ReviewerTopics.Provider value={topicsWritten}>
        <LetterPane letter={letterWriting} issues={letterIssues} doing={doing} pick={revealed}
          onShowIssue={note => doing.open(note)} />
      </ReviewerTopics.Provider>
    </GroupLabels.Provider>
  );
  const reviewPanel = (
    <GroupLabels.Provider value={groupLabels}>
      <ReviewerTopics.Provider value={topicsWritten}>
        <ReviewPanel
          risks={risks} unfiled={unfiled} issueCount={myIssues.length} group={myGroupName}
          others={othersRaised} about={about} reveal={revealed} storedAs={`iap.review.entry.${path}`}
          listFolded={listFolded} onListFolded={setListFolded}
          doing={{ ...doing, decision: reviewActions, actions: { ...pageActions, together } }}
          full={reviewFull} onFull={spreadReview} headed={reviewFull || narrow}
          letter={letterWriting}
        />
      </ReviewerTopics.Provider>
    </GroupLabels.Provider>
  );
  // The panel beside the page: the notes on what is read, saying how many, or the review. On a narrow
  // screen, where the notes go along the page, the choice is between the page and the review
  const tabCount = (count: string) => <Box component="span" sx={{ ml: 0.75, color: "text.secondary" }}>{count}</Box>;
  const sideTabs = (
    <FolderTabs<SideTab> value={sideTab} onChange={setSideTab} narrow={narrow} label="What to show beside the page"
      tabs={[ { value: "notes", label: narrow ? "Submission" : <span>
        Notes{current && tabCount(String(notesOf(current).filter(note => showing.has(note.kind) && noteFound(note))
          .length))}
      </span> }, { value: "review", label: "Review" } ]} />
  );

  // PRETOTYPE: what changed in a part since the submission was sent back, as its contents entry says it
  const changeChip = (change: PartChange | undefined) => change && (
    <Tooltip title={change.said} placement="right">
      <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, px: 0.5,
        lineHeight: 1.6, borderRadius: 1, bgcolor: "action.selected", color: "text.secondary" }}>
        <DifferenceOutlined sx={{ fontSize: "0.9rem" }} />{change.shown}
      </Box>
    </Tooltip>
  );

  // What a contents entry says under its name: what changed, how many notes of each kind, and which other groups
  const entryFacts = (requirement: Requirement, counted: ReviewNote[]) => (
    <>
      {/* How many notes of each kind shown, on a line of their own so the name keeps the row's width;
          PRETOTYPE: led by what changed since the submission was last sent back */}
      {!terms && (counted.length > 0 || changeOf(requirement)) && (
        <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
          {/* A document's, how many changes once they are counted */}
          {changeOf(requirement)?.document ? (
            <DocumentChangeCount {...changeOf(requirement)?.document as { older: string; newer: string }}
              shown={changeCounts[changeOf(requirement)?.document?.uuid ?? ""]}>
              {count => count === undefined ? changeChip(changeOf(requirement))
                : changeChip({ shown: String(count),
                  said: `${count === 1 ? "1 change" : `${count} changes`} since the version sent back` })}
            </DocumentChangeCount>
          ) : changeChip(changeOf(requirement))}
          {counted.length > 0 && (
            <Tooltip title={countText(counted)} placement="right">
              <Box component="span" sx={{ display: "inline-flex", flexWrap: "wrap", gap: 0.5 }}>
                {NOTE_KINDS.map(({ kind }) => {
                  const many = counted.filter(note => note.kind === kind).length;
                  return many > 0 && (
                  // Each on its kind's tint, as its notes are, to stand out on the contents' own
                    <KindCount key={kind} kind={kind} count={many} />
                  );
                })}
              </Box>
            </Tooltip>
          )}
        </Box>
      )}
      {/* Focused, every part listed is the reviewer's, so only the other groups reviewing it, as the
          questions show them */}
      <Box component="span" sx={{ display: "block", mt: 0.25, "&:empty": { display: "none" } }}>
        <GroupChips mine={myGroups} groups={focused
          ? groupsOf(requirement)?.filter(one => !myGroups.includes(one.group)) : groupsOf(requirement)} />
      </Box>
    </>
  );
  // PRETOTYPE: the entries given; on a wide screen the package apart, kept at the foot of the contents, under the rest
  const railOf = (entries: Requirement[], label = "Requirements") => (narrow ? (
    <TextField
      select fullWidth size="small" label="Requirement"
      value={current?.name === SUBMISSION_FORM && formParts.some(one => one.name === formPart) ? formPart
        : current?.name ?? ""}
      onChange={event => go(event.target.value)}
    >
      {/* PRETOTYPE: the Submission form's forms under it, indented, each going to its place */}
      {listed.flatMap(requirement => [ requirement, ...requirement.name === SUBMISSION_FORM ? formParts : [] ])
        .map(requirement => (
          <MenuItem key={requirement.name} value={requirement.name}
            sx={formNames.has(requirement.name) ? { pl: `${16 + ICON_ROOM}px` } : undefined}>
            {!formNames.has(requirement.name) && (
              <PartIcon requirement={requirement} sx={{ fontSize: "1rem", mr: `${ICON_ROOM - 16}px` }} />
            )}
            {requirement.label} ({terms ? `${hitCount(requirement) ?? "…"} found`
              : notesOf(requirement).filter(countedHere).length})
          </MenuItem>
        ))}
    </TextField>
  ) : (
    <List dense disablePadding aria-label={label}>
      {entries.map(requirement => {
        const counted = notesOf(requirement).filter(countedHere);
        // While searching, how many times it has the terms instead, and greyed out when none
        const found = hitCount(requirement);
        // PRETOTYPE: the Submission form says only its name, its forms under it saying the rest
        const isWhole = requirement.name === SUBMISSION_FORM;
        return (
          // With a second part open, both are marked, the one being worked in a tab of the page; on a wide screen, any
          // other offers to open it below the one shown, to compare them
          <Box key={requirement.name} sx={{ position: "relative",
            "&:has(> .MuiListItemButton-root:hover) .open-below, & .open-below:hover, & .open-below:focus-visible": {
              opacity: 1 } }}>
            <ListItemButton
              ref={requirement.name === current?.name ? setReadEntry : undefined}
              selected={requirement.name === top?.name || requirement.name === bottom?.name}
              // PRETOTYPE: beside the Letter of Review, the contents fold back in once a part is chosen
              onClick={() => {
                go(requirement.name);
                if (inLetter) {
                  setLetterRail(false);
                }
              }}
              // PRETOTYPE: the Submission form, while read, stays on the contents' tint, its stripe running down
              // its forms, the one in view alone white as the page it joins
              sx={isWhole ? theme => ({ ...entrySx(found === 0)(theme), "&&.Mui-selected": { bgcolor: "transparent" },
                "&&.Mui-selected:hover": { bgcolor: theme.alpha(theme.palette.background.paper, 0.5) } })
                : entrySx(found === 0)}
            >
              <ListItemIcon sx={{ minWidth: ICON_ROOM, mt: 0.5 }}>
                <PartIcon requirement={requirement} sx={{ fontSize: "1rem" }} />
              </ListItemIcon>
              <ListItemText
                primary={
                // What a requirement asks for: under the one being read, on hover over the name of the others
                  <Tooltip
                    placement="right" describeChild disableInteractive
                    title={requirement.name === current?.name ? "" : requirement.description ?? ""}
                  >
                    <span className="requirement-name">{requirement.label}</span>
                  </Tooltip>
                }
                secondary={<>
                  {requirement.name === current?.name && requirement.description}
                  {/* PRETOTYPE: what approved this document, which version, and until when */}
                  {approvalsOf(requirement.name).map(one => (
                    <Box key={`${one.requirement} ${one.version}`} component="span"
                      sx={{ display: "flex", alignItems: "flex-start", gap: 0.5, mt: 0.5, typography: "caption",
                        color: "success.main" }}>
                      <TaskAltOutlined sx={{ fontSize: "0.9rem", mt: "0.1em" }} />
                      {`Approved by ${one.by}, version ${one.version}, until ${one.until}`}
                    </Box>
                  ))}
                  {!isWhole && entryFacts(requirement, counted)}
                </>}
                slotProps={{ primary: { variant: "body2" }, secondary: { variant: "caption", component: "div" } }}
                sx={{ my: 0.25 }}
              />
              <Stack direction="row" sx={{ alignItems: "center", ml: 1, flexShrink: 0 }}>
                {terms && found !== undefined && found > 0 && (
                  <Tooltip title={found === 1 ? "Found once" : `Found ${found} times`} placement="right">
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, color: "text.secondary" }}>
                      <SearchOutlined sx={{ fontSize: "0.9rem" }} />
                      <Typography variant="caption">{found}</Typography>
                    </Stack>
                  </Tooltip>
                )}
                {bottom && (requirement.name === top?.name || requirement.name === bottom.name) && (
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {requirement.name === top?.name ? "Top" : "Below"}
                  </Typography>
                )}
                {/* Where the entry leads, once the pointer is on it */}
                <ChevronRightOutlined
                  className="requirement-go" fontSize="small"
                  sx={{ color: "primary.main", ml: 0.25, visibility: requirement.name === current?.name ? "hidden" : undefined }}
                />
              </Stack>
            </ListItemButton>
            {requirement.name !== top?.name && requirement.name !== bottom?.name && (
              <Tooltip title="Open below in split view" placement="right" disableInteractive>
                <IconButton
                  className="open-below" size="small" aria-label={`Open ${requirement.label} below in split view`}
                  onClick={() => openBelow(requirement.name)}
                  // Left of where the entry's caret shows on hover, clear of it
                  sx={{ position: "absolute", top: 4, right: 44, opacity: 0, bgcolor: "background.paper",
                    "&:hover": { bgcolor: "background.paper" } }}
                >
                  <SplitscreenOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            {isWhole && <Box>{formParts.map(part => {
              const partCounted = notesOf(part).filter(countedHere);
              const partFound = hitCount(part);
              const reading = current?.name === SUBMISSION_FORM;
              return (
                <ListItemButton
                  key={part.name} selected={reading && formPart === part.name}
                  onClick={() => {
                    go(part.name);
                    if (inLetter) {
                      setLetterRail(false);
                    }
                  }}
                  // Indented under it, its stripe running on while it is read, the form in view white as a tab of
                  // the page
                  sx={theme => ({ ...entrySx(partFound === 0)(theme), pl: `${16 + ICON_ROOM}px`, py: 0.75,
                    ...reading ? { borderColor: "primary.main" } : {},
                    "&&.Mui-selected, &&.Mui-selected:hover": { bgcolor: "background.paper", borderColor: "primary.main" },
                    // Not bold, as the headings under a heading are not, but for the one in view
                    "& .requirement-name": { color: "primary.main", fontWeight: "fontWeightRegular" },
                    "&.Mui-selected .requirement-name": { fontWeight: "fontWeightMedium" } })}
                >
                  <ListItemText
                    primary={<span className="requirement-name">{part.label}</span>}
                    secondary={entryFacts(part, partCounted)}
                    slotProps={{ primary: { variant: "body2" }, secondary: { variant: "caption", component: "div" } }}
                    sx={{ my: 0 }}
                  />
                  {terms && partFound !== undefined && partFound > 0 && (
                    <Tooltip title={partFound === 1 ? "Found once" : `Found ${partFound} times`} placement="right">
                      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, ml: 1, color: "text.secondary" }}>
                        <SearchOutlined sx={{ fontSize: "0.9rem" }} />
                        <Typography variant="caption">{partFound}</Typography>
                      </Stack>
                    </Tooltip>
                  )}
                </ListItemButton>
              );
            })}</Box>}
          </Box>
        );
      })}
    </List>
  ));
  const packageEntry = listed.find(one => one.name === PACKAGE);

  // PRETOTYPE: the tours' steps, as the reader's role and the screen's width have them
  const tourEnd: TourStep = { target: "[data-tour='tour']", placement: "bottom-end", title: "Take the tour again",
    text: "Come back to this tour any time from here." };
  const showSide = (tab: SideTab) => () => {
    setSideTab(tab);
    setSideOpen(true);
  };
  const reviewSteps: TourStep[] = [
    { target: "[data-tour='contents']", placement: "right-start", title: "The submission",
      text: `The submission form, its sections listed under it, and each document, with the number of notes on each. `
        + `Select one to read it, or a section to go to it.${railOpen
        || narrow ? " The Focused / All switch picks between just the parts your review covers and the whole "
          + "submission." : ""}` },
    { target: "[data-tour='page']", placement: narrow ? "bottom" : "left-end", title: "Read and annotate",
      text: "Select text to write a note or raise an issue. Highlights mark passages with notes. The AI's findings "
        + "appear as highlights as well." },
    ...narrow ? [] : [ { target: "[data-tour='side']", placement: "left-start" as const, title: "Notes",
      text: "The notes on the part you're reading, from you, the AI and other reviewers. Choose which kinds to show "
        + "along the top.", before: showSide("notes") } ],
    { target: "[data-tour='side'], [data-tour='review']", placement: "left-start",
      title: chairOf ? "The Coordinator's review" : "Your review",
      text: "Everything to consider, from the AI pre-review, the issue library and the issues raised. Switch between "
        + "viewing by source and by risk.", before: showSide("review") },
    { target: "[data-tour='decision']", placement: "top-end", title: chairOf ? "Deciding" : "Asking and deciding",
      text: chairOf ? "Open the Letter of Review to read it, change it and decide."
        : lettered ? "Send the study team a pre-screen of your questions while you keep reviewing. When the issues are "
          + "ready, draft "
          + "the Letter of Review, which goes to the Chair. If nothing needs changing, recommend approval instead."
          : <>Send the study team a pre-screen of your questions while you keep reviewing. <b>Request changes</b> sends
            all your
            issues to the study team and pauses the clock until they answer. <b>{reviewActions.approveLabel}</b> when
            nothing&apos;s left.</> },
    tourEnd,
  ];
  const letterSteps: TourStep[] = [
    { target: "[data-tour='letter']", placement: "left-start", title: "The Letter of Review",
      text: chairOf ? "The letter as the study team will receive it, listing the Coordinator's issues. Select an "
        + "issue to edit it, comment on it for the Coordinator, or see the passages of the submission it relates to."
        : "The letter as the study team will receive it, listing the issues you raised. Select an issue to edit or "
          + "remove it, or to see the passages of the submission it relates to." },
    ...letterWriting?.onRemarks ? [ { target: "[data-tour='letter-add']", placement: "top-start" as const,
      title: "Updating the LoR", text: "Add an issue here and it goes into its section. Supporting text under the "
        + "issues is optional." } ] : [],
    { target: "[data-tour='letter-notes']", placement: "bottom", title: "The submission beside it",
      text: "Only the issues listed in the letter are marked by default. Select text there to raise another issue. "
        + "Show notes to see the other notes and the AI's findings." },
    { target: "[data-tour='letter-send']", placement: "bottom-end", title: "Sending it",
      text: !chairOf ? "When it's ready, send it to the Chair, who sends it to the study team or returns it to you."
        : recommendsApproval ? "The Coordinator recommends approval. Approve here, return it to the Coordinator, or "
          + "send the study to the full board."
          : "Send it to the study team when it's ready, return it to the Coordinator, or send the study to the full "
            + "board." },
    { target: "[data-tour='letter-close']", placement: "bottom-end", title: "Back to the review",
      text: "What you change here is saved as you go. Close the letter, or press Esc, to go back to the review." },
    tourEnd,
  ];
  const tour = inLetter ? letterTour : reviewTour;

  const screen = (
    <Stack spacing={1.5}>
      <GuidedTour key={inLetter ? "letter" : "review"} steps={inLetter ? letterSteps : reviewSteps}
        open={tour.open(inLetter || Boolean(current))} onClose={tour.finish} />
      {/* The app bar names the submission, but a phone's has room for its identifier only, and a short screen folds
          the bar away: those repeat the title and the time left */}
      <Box sx={theme => ({ display: { sm: "none" },
        [`@media (max-height: ${theme.iapShell?.frameTop?.collapseHeight ?? 500}px)`]: { display: "block" } })}>
        <Typography variant="h6" aria-hidden sx={{ lineHeight: 1.3 }}>{text(submission.title)}</Typography>
        {!decidedForGood && <Countdown {...clockOf(submission, myApproval)} />}
      </Box>
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1, alignItems: { sm: "center" }, display: { md: "none" } }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Box sx={{ flex: 1 }}>{search(false)}</Box><TourButton onClick={startTour} />
        </Stack>
      </Stack>
      {/* On a wide screen, the workspace fills the window under the app bar, the panels side by side, each as tall as
          the others, scrolling on its own; on a narrow one, the page or the review, chosen above them, with which notes
          are shown along the page */}
      <Stack sx={{ gap: 1.5, height: { md: PANEL_HEIGHT } }}>
        {/* PRETOTYPE: the review of another group than the one that sent the submission back started on the version
          before; a newer one came in since. Said only, for now: the review is of the latest version */}
        {!viewed && newerSince && (
          <Alert severity="info" icon={<HistoryOutlined />} sx={{ py: 0, alignItems: "center", flexShrink: 0 }}>
            {`A newer version came in on ${shortDate(newerSince.at)}, after ${groupLabels.get(newerSince.group)
              ?? "a reviewer group"} sent it back on ${shortDate(newerSince.sentBack)}. Your review started on the `
              + "earlier version."}
          </Alert>
        )}
        {/* PRETOTYPE: an older version read instead of the latest says so, and leads back to it */}
        {viewed && (
          <Alert severity="info" icon={<HistoryOutlined />} sx={{ py: 0, alignItems: "center", flexShrink: 0 }}
            action={<Button color="inherit" size="small" onClick={() => setViewing(undefined)}>
              Back to the latest version
            </Button>}>
            {`You're reading the ${versionName(viewed.at).replace("Version", "version")}, as ${groupLabels.get(viewed.group)
              ?? "a reviewer group"} sent it back. Nothing can be written in it.`}
          </Alert>
        )}
        {/* PRETOTYPE: the Letter of Review's own mode, under its bar, beside the page or, on a phone, instead of it */}
        {letterWriting && inLetter && (
          <LetterBar letter={letterWriting} onClose={closeLetter} notesShown={letterNotes}
            onNotesShown={setLetterNotes} />
        )}
        {narrow && inLetter && (
          // Under its bar, as the frame the bar heads
          <Paper data-tour="letter" sx={{ display: "flex", flexDirection: "column", mt: -1.5, borderTop: 0,
            borderTopLeftRadius: 0, borderTopRightRadius: 0 }}>
            {letterPane}
          </Paper>
        )}
        {narrow && !inLetter && sideTabs}
        {narrow && !inLetter && sideTab === "review" && (
          <Paper data-tour="review" sx={{ display: "flex", flexDirection: "column" }}>{reviewPanel}</Paper>
        )}
        {narrow && !inLetter && sideTab === "notes" && noteFilters}
        {narrow && !inLetter && sideTab === "notes" && resolvedLine}
        <Stack direction={{ xs: "column", md: "row" }}
          sx={{ gap: 1.5, alignItems: { xs: "flex-start", md: "stretch" }, flex: { md: 1 }, minHeight: { md: 0 },
            position: "relative", ...narrow && (sideTab === "review" || inLetter) ? { display: "none" } : {},
            // PRETOTYPE: in the letter's mode, right under its bar, the panels reaching its edges
            ...inLetter && !narrow ? { mt: -1.5 } : {} }}>
          {/* Under the review over the whole workspace, the submission is folded to the left, as the contents fold, and
            unfolds back beside it */}
          {full && !narrow && (
            // On the page's own grey, covering the contents and the page as the review beside it does
            <Box sx={{ position: "absolute", inset: 0, zIndex: 2, bgcolor: "background.default" }}>
              <Paper sx={{ height: "100%", width: FOLDED_WIDTH, py: 1, display: "flex", flexDirection: "column",
                alignItems: "center", gap: 1 }}>
                <Tooltip title="Back beside the page" placement="right" disableInteractive>
                  <IconButton size="small" aria-label="Show the submission beside the review"
                    onClick={() => spreadReview(false)}>
                    <KeyboardDoubleArrowRightOutlined />
                  </IconButton>
                </Tooltip>
                <Typography variant="caption" sx={{ writingMode: "vertical-rl", transform: "rotate(180deg)",
                  color: "text.secondary", whiteSpace: "nowrap" }}>
                  Submission
                </Typography>
              </Paper>
            </Box>
          )}
          {(inLetter ? letterRail : railOpen) || narrow ? (
            <ContentsRail title="Submission contents" narrow={narrow} tour="contents" controls={
              <ToggleButtonGroup
                exclusive fullWidth size="small" value={focused ? "focused" : "all"} aria-label="What to show"
                onChange={(_event, value: string | null) => value && setFocused(value === "focused")}
                sx={{ px: 1.5, pb: 1, "& .MuiToggleButton-root": { py: 0.25, textTransform: "none" } }}
              >
                <Tooltip describeChild disableInteractive title={myGroupLabel ? `Only what the ${groupShortName(myGroupLabel)} review covers`
                  : "Only what your review covers"}>
                  <ToggleButton value="focused">Focused</ToggleButton>
                </Tooltip>
                <Tooltip describeChild disableInteractive title="The whole submission">
                  <ToggleButton value="all">All</ToggleButton>
                </Tooltip>
              </ToggleButtonGroup>
            } onFold={full ? undefined : () => (inLetter ? setLetterRail(false) : setRailOpen(false))}>
              {!narrow && pinned === "above" && pinnedEntry}
              {narrow ? railOf(listed) : (
                <PanelBody follow={current?.name} noScrollbar>
                  {railOf(listed.filter(one => one !== packageEntry))}
                </PanelBody>
              )}
              {!narrow && pinned === "below" && pinnedEntry}
              {!narrow && packageEntry && (
                <Box sx={theme => ({ flexShrink: 0, boxShadow: `0 -1px 0 ${(theme.vars ?? theme).palette.divider}` })}>
                  {railOf([ packageEntry ], "The submission package")}
                </Box>
              )}
            </ContentsRail>
          ) : (
            <FoldedContents label="Submission contents" tour="contents"
              onOpen={() => (inLetter ? setLetterRail(true) : setRailOpen(true))} />
          )}
          {/* As tall as the panels, so the contents' tab always meets it; its notes go down its right edge, so it keeps no
            room there or under them. A form gets more room around its questions than a document, whose viewer brings
            its own */}
          <GroupLabels.Provider value={groupLabels}>
            <ReviewerTopics.Provider value={topicsWritten}>
              {/* The page, with tags on its edges folding the panels beside it away, or bringing them back */}
              {/* Not where the review spread over the whole workspace is laid, which covers the contents too */}
              <WorkspacePage narrow={narrow} tour="page" joined={inLetter ? letterRail : railOpen} positioned={!full}>
                {narrow ? current && (
                  <>
                    {isFormRequirement(current) && (
                      <Box sx={{ flex: { md: 1 }, minHeight: { md: 0 } }}>
                        <SearchContext.Provider value={searchContext}>
                          <FormReview
                            items={answered(current.items)} data={searchedData}
                            groups={focused ? othersGroups : groups}
                            myGroups={myGroups} shown={phoneShown}
                            onEvidence={openEvidence} actions={pageActions}
                            notesWidth={notesWidth} onNotesWidth={setNotesWidth}
                            selected={mark.id} onSelect={id => setMark(currentMark => ({ ...currentMark, id }))}
                            heading={title}
                            formLabel={current.label} parts={current.name === SUBMISSION_FORM}
                          />
                        </SearchContext.Provider>
                      </Box>
                    )}
                    {isDocumentRequirement(current) && shownDocument && (
                      <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                        {/* Drawn again on coming back from the review, as it cannot lay out its pages while hidden */}
                        <DocumentReview
                          key={`${current.name} ${sideTab}`}
                          document={shownDocument} data={searchedData} shown={phoneShown} selected={mark.id}
                          compareWith={comparing(shownDocument)} hideChanges={!showChanges}
                          onHideChanges={hidden => setShowChanges(!hidden)}
                          onChangeCount={count => countChanges(shownDocument.uuid, count)}
                          onSelect={id => setMark(currentMark => ({ ...currentMark, id }))} page={mark.page}
                          actions={pageActions} questionLabel={questionLabel}
                          search={{ query: terms, ...documentStep }} onSearch={setDocumentFound}
                          notesWidth={notesWidth} onNotesWidth={setNotesWidth}
                          heading={title}
                          onShowAnswer={openAnswer}
                          downloadName={packageDownload(current)}
                          onClose={() => go(listed.find(isFormRequirement)?.name ?? current.name)}
                        />
                      </Box>
                    )}
                  </>
                ) : (
                  // One part, or two one above the other, beside the notes of the one being worked in, listed down the
                  // right as tall as the panel
                  <Box ref={setWorkArea} sx={{ display: "flex", height: "100%", minHeight: 0 }}>
                    <Box ref={setPaneColumn} sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                      {top && part("top", top)}
                      {bottom && (
                        <RowSplit at={splitAt} onAt={setSplitAt} container={() => paneColumn} label="Resize the parts" />
                      )}
                      {bottom && part("bottom", bottom)}
                    </Box>
                    {inLetter ? (
                      <SidePanel width={letterShown} shown onWidth={setLetterWidth} container={() => workArea}
                        least={LETTER_LEAST} pageLeast={PAGE_LEAST} onReset={() => setLetterWidth(LETTER_WIDTH)}
                        resizeLabel="Resize the letter" plain tour="letter">
                        {letterPane}
                      </SidePanel>
                    ) : (
                      <SidePanel
                        width={notesShown} shown={sideShown} onWidth={setNotesWidth} container={() => workArea}
                        least={NOTES_LEAST} pageLeast={PAGE_LEAST} onReset={() => setNotesWidth(NOTES_WIDTH)}
                        resizeLabel="Resize the notes" over={full} tour="side"
                        // Its tabs on its inner edge. With the review shown, the way to spread it over the whole
                        // workspace sits at the end of its tab, laid over it rather than in it, so the tab keeps its
                        // tint and its bar
                        header={!full && (
                          <>
                            {sideTabs}
                            {sideTab === "review" && (
                              <Box sx={{ position: "absolute", right: 4, top: 3, bottom: 0, display: "flex",
                                alignItems: "center" }}>
                                <Tooltip disableInteractive title="Open over the whole workspace" placement="left">
                                  <IconButton size="small" aria-label="Show the review over the whole workspace"
                                    onClick={() => spreadReview(true)}>
                                    <OpenInFullOutlined fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </Box>
                            )}
                          </>
                        )}
                        onFold={full ? undefined : () => setSideOpen(false)} foldLabel="Hide the notes and review"
                      >
                        {/* Kept while the review is shown, the notes listed into it by the page staying in step */}
                        <Box sx={{ flex: 1, minHeight: 0, flexDirection: "column",
                          display: sideTab === "notes" ? "flex" : "none" }}>
                          {noteFilters}
                          {/* Of two parts, which one's notes these are */}
                          {bottom && current && (
                            <Typography variant="body2" sx={{ px: 1.5, pt: 1.25, color: "text.secondary" }}>
                              Notes on <Box component="b" sx={{ color: "primary.main" }}>{current.label}</Box>
                            </Typography>
                          )}
                          <Box
                            ref={setNotesSlot}
                            sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column",
                              "&:empty::before": { content: "\"No notes here yet\"", color: "text.secondary",
                                typography: "body2", textAlign: "center", py: 2 } }}
                          />
                          {resolvedLine}
                          {wholeKinds.length > 0 && (
                            <WholeNotes notes={wholeNotes} kinds={wholeKinds} actions={pageActions}
                              opened={wholeOpened} />
                          )}
                        </Box>
                        {sideTab === "review" && reviewPanel}
                      </SidePanel>
                    )}
                  </Box>
                )}
                {dialog === "sentLetter" && lastLetter && (
                  <SentLetter letter={lastLetter} onClose={() => setDialog(undefined)} />
                )}
                {asking && (
                  // PRETOTYPE: the questions to ask, all ticked to start with, and what the study team will read
                  <ConfirmActionDialog
                    title="Send pre-screen" width="md" onClose={() => setAsking(undefined)}
                    confirmLabel={askingChosen.length === 1 ? "Send 1 question" : `Send ${askingChosen.length} questions`}
                    workingLabel="Sending…"
                    onConfirm={askChosenQuestions}
                  >
                    <DialogContentText sx={{ mb: 1 }}>
                      The study team answers in the app, and you see their answers under each question. The study
                      stays in review and the clock keeps running. Asked, a question can&apos;t be changed, only
                      replied to, and it stays out of your letter.
                    </DialogContentText>
                    <Stack sx={{ mb: 2 }}>
                      {asking.map(note => (
                        <FormControlLabel key={note.id} sx={{ alignItems: "flex-start", mx: 0, py: 0.5 }}
                          control={<Checkbox size="small" sx={{ mt: -0.5 }} checked={askChosen.has(note.id)}
                            onChange={event => setAskChosen(current => {
                              const next = new Set(current);
                              if (event.target.checked) {
                                next.add(note.id);
                              } else {
                                next.delete(note.id);
                              }
                              return next;
                            })} />}
                          label={<Box>
                            <Typography variant="body2">{note.text}</Typography>
                            {about(note) && (
                              <Typography variant="caption" sx={{ color: "text.secondary", fontStyle: "italic" }}>
                                {about(note)}
                              </Typography>
                            )}
                          </Box>} />
                      ))}
                    </Stack>
                    {askingChosen.length > 0 && (
                      <EmailPreview email={askEmail({ review: myGroupLabel, identifier: text(submission.identifier),
                        title: text(submission.title), pi: text(submission.pi), issues: askingChosen, about })} />
                    )}
                  </ConfirmActionDialog>
                )}
                {dialog === "changes" && (
                // What is sent, as the study team will read it, before it is
                  <ConfirmActionDialog
                    title={lettered ? "Request changes?" : "Send to the study team?"} confirmLabel="Send"
                    workingLabel="Sending…" width="md" onClose={() => setDialog(undefined)}
                    onConfirm={() => sendLetter(lettered ? letterText(letter) : emailText(email))}
                  >
                    <DialogContentText sx={{ mb: 2 }}>
                      {`The study team will get this ${lettered ? "letter" : "email"}. It pauses the clock until they `
                          + "answer, and your issues in it can't be changed after, only replied to."}
                    </DialogContentText>
                    {lettered ? <LetterPage letter={letter} /> : <EmailPreview email={email} />}
                  </ConfirmActionDialog>
                )}
                {dialog === "toChair" && (
                  <ConfirmActionDialog
                    title="Send your letter to the Chair?" confirmLabel="Send to the Chair" workingLabel="Sending…"
                    width="md" onClose={() => setDialog(undefined)}
                    onConfirm={() => leavingLetter(decide(WITH_CHAIR, undefined, { recommends: "changes-requested" }))}
                  >
                    <DialogContentText sx={{ mb: 2 }}>
                      The Chair gets this email, then sends your letter to the study team, sends the study to the full
                      board, or returns your letter to you. The review clock keeps running meanwhile.
                    </DialogContentText>
                    <EmailPreview email={chairEmail({ coordinator: myName, chair: chairName,
                      identifier: text(submission.identifier), title: text(submission.title),
                      points: letter.sections.flatMap(section => section.points).length,
                      link: chairLink(window.location.origin, path) })} />
                  </ConfirmActionDialog>
                )}
                {dialog === "chairSend" && (
                  <ConfirmActionDialog
                    title={`Send ${coordinator}'s letter to the study team?`} confirmLabel="Send"
                    workingLabel="Sending…" width="md" onClose={() => setDialog(undefined)}
                    onConfirm={() => leavingLetter(decide("send", letterText(letter)))}
                  >
                    <DialogContentText sx={{ mb: 2 }}>
                      {`The study team will get this letter from ${myName}. It pauses the clock until they answer, `
                          + "and the issues in it can't be changed after, only replied to."}
                    </DialogContentText>
                    <LetterPage letter={letter} />
                  </ConfirmActionDialog>
                )}
                {dialog === "chairReturn" && (
                  <ConfirmActionDialog
                    title={`Return the letter to ${coordinator}?`} confirmLabel="Return" workingLabel="Returning…"
                    onClose={() => setDialog(undefined)}
                    onConfirm={async () => {
                      await leavingLetter(decide("return", returnNote.trim() || undefined));
                      setReturnNote("");
                    }}
                  >
                    <DialogContentText sx={{ mb: 2 }}>
                      {`${coordinator} gets it back with your changes and comments, to send it to you again.`}
                    </DialogContentText>
                    <TextField multiline minRows={3} fullWidth label={`A note for ${coordinator} (optional)`}
                      value={returnNote} onChange={event => setReturnNote(event.target.value)} />
                  </ConfirmActionDialog>
                )}
                {dialog === "recommend" && (
                  <ConfirmActionDialog
                    title={`Recommend approving ${text(submission.identifier)}?`} confirmLabel="Send to the Chair"
                    workingLabel="Sending…" width="md" onClose={() => setDialog(undefined)}
                    onConfirm={() => decide(WITH_CHAIR, undefined, { recommends: "approved" })}
                  >
                    {stillOpen}
                    <DialogContentText sx={{ mb: 2 }}>
                      Only the Chair approves. They get this email, then approve the study, send it to the full board,
                      or return it to you. The review clock keeps running meanwhile.
                    </DialogContentText>
                    <EmailPreview email={chairEmail({ coordinator: myName, chair: chairName,
                      identifier: text(submission.identifier), title: text(submission.title), points: 0,
                      link: chairLink(window.location.origin, path), recommends: "approved" })} />
                  </ConfirmActionDialog>
                )}
                {dialog === "approve" && (
                  <ConfirmActionDialog
                    title={consulting ? `Finish your review of ${text(submission.identifier)}?`
                      : decision ? `Approve ${text(submission.identifier)} and send the decision letter?`
                        : `Approve ${text(submission.identifier)}?`}
                    confirmLabel={consulting ? "Finish" : decision ? "Approve and send" : "Approve"}
                    workingLabel={consulting ? "Finishing…" : "Approving…"} width={decision ? "md" : undefined}
                    // PRETOTYPE: the REB's approval records itself on each version it approves, with until when
                    onConfirm={() => leavingLetter(decision
                      ? decide("approved", letterText(decision),
                        { approvedVersions: approvedDocuments.map(one => one.uuid), validUntil })
                      : decide("approved", suggestions.length > 0
                        ? approvalLetter({ ...letterInput, issues: suggestions }) : undefined))}
                    onClose={() => setDialog(undefined)}
                  >
                    {stillOpen}
                    {!decision && suggestions.length > 0 && (
                      <DialogContentText sx={{ mb: 1 }}>
                        Your {suggestions.length === 1 ? "suggestion goes" : `${suggestions.length} suggestions go`} to
                        the study team with the approval.
                      </DialogContentText>
                    )}
                    <DialogContentText sx={decision ? { mb: 2 } : undefined}>
                      {consulting ? "Finishing your review cannot be taken back." : "An approval cannot be taken back."}
                      {decision && " The study team receives this letter, which approves these documents in these "
                          + "versions."}
                    </DialogContentText>
                    {decision && (
                      <TextField
                        type="date" size="small" label="Approval valid until" value={validUntil}
                        onChange={event => event.target.value && setValidUntil(event.target.value)}
                        slotProps={{ inputLabel: { shrink: true },
                          htmlInput: { min: localDay(new Date()) } }}
                        helperText="Set for this submission; the letter says it."
                        sx={{ mb: 2 }}
                      />
                    )}
                    {decision && <LetterPage letter={decision} />}
                  </ConfirmActionDialog>
                )}
                {dialog === "board" && (
                  <EscalateDialog
                    open title={text(submission.title)} identifier={text(submission.identifier)}
                    pi={text(submission.pi)}
                    summary={data.answers.get("study/summary")?.values.at(0) ?? ""}
                    parts={listed.map(one => ({ name: one.name, label: one.label }))}
                    issues={openIssues} about={about}
                    onClose={() => setDialog(undefined)}
                  />
                )}

              </WorkspacePage>
              {!sideShown && !inLetter && (
                <FoldedSide<SideTab> label="Show the notes and the review" current={sideTab}
                  tabs={[ [ "notes", "Notes" ], [ "review", "Review" ] ]}
                  onOpen={tab => {
                    setSideTab(tab);
                    setSideOpen(true);
                  }} />
              )}
            </ReviewerTopics.Provider>
          </GroupLabels.Provider>
        </Stack>
      </Stack>
    </Stack>
  );
  // PRETOTYPE: whoever writes a comment anywhere on the screen chooses its readers among the submission's reviewers
  return <CommentAudiences.Provider value={commentAudience}>{screen}</CommentAudiences.Provider>;
}
