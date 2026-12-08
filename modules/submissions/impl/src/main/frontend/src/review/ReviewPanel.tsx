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

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import AddOutlined from "@mui/icons-material/AddOutlined";
import ArrowDownwardOutlined from "@mui/icons-material/ArrowDownwardOutlined";
import ArrowUpwardOutlined from "@mui/icons-material/ArrowUpwardOutlined";
import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import CheckOutlined from "@mui/icons-material/CheckOutlined";
import ChevronRightOutlined from "@mui/icons-material/ChevronRightOutlined";
import CloseFullscreenOutlined from "@mui/icons-material/CloseFullscreenOutlined";
import ExpandLessOutlined from "@mui/icons-material/ExpandLessOutlined";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import ForwardToInboxOutlined from "@mui/icons-material/ForwardToInboxOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import LibraryBooksOutlined from "@mui/icons-material/LibraryBooksOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import OpenInFullOutlined from "@mui/icons-material/OpenInFullOutlined";
import QuestionAnswerOutlined from "@mui/icons-material/QuestionAnswerOutlined";
import RateReviewOutlined from "@mui/icons-material/RateReviewOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import SendOutlined from "@mui/icons-material/SendOutlined";
import SpaceDashboardOutlined from "@mui/icons-material/SpaceDashboardOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import {
  Box, Button, ButtonBase, Checkbox, FormControlLabel, IconButton, InputAdornment, LinearProgress, Link, Stack,
  Switch, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from "@mui/material";

import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";
import { useNarrowerThan } from "@iap/frontend-commons/useNarrowerThan";
import { fadeEdges, useScrollEdges } from "@iap/frontend-commons/useScrollEdges";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";

import AiGrid from "./AiGrid";
import Composer from "./Composer";
import IssuesGrid, { EmptyBox } from "./IssuesGrid";
import LibraryGrid, { LibraryKind, libraryRows } from "./LibraryGrid";
import { KindCount } from "./noteIcons";
import PolicyCitation from "./PolicyCitation";
import { pulseWhenThere } from "./pulse";
import { AiCards, IssueCards, LibraryCards, matches, ReviewCards } from "./ReviewCards";
import { IMPORTANCE_NAMES, NATURE_NAMES, severityShown, SEVERITIES, type Nature, type NoteKind, type ReviewNote,
  type Topic } from "./reviewData";
import ReviewSummary from "./ReviewSummary";
import { FoldButton, PanelBody } from "./sidePanel";
import { FoldedContents } from "./workspace";

import type { ReviewActions } from "./FormReview";
import type { LetterWriting } from "./LetterMode";

// An answer the protocol contradicts, by the extracted answer read from it
export interface Mismatch {
  question: string;
  answer: string;
  protocol: string;
  evidence: ReviewNote;
}

// One of the risks the reviewer's group weighs, as their review goes through it
export interface RiskReview {
  topic: Topic;
  // The AI pre-review's read of it; what it raised under it, still open or settled by the reviewer; and the answers
  // drawn on that the protocol contradicts
  assessment?: string;
  aiOpen: ReviewNote[];
  aiSettled: ReviewNote[];
  mismatches: Mismatch[];
  // The reviewer's own issues filed under it
  issues: ReviewNote[];
  considered: boolean;
}

// What other reviewers raised, by group: how many issues, and how many of those on what this reviewer also reviews
export interface OthersRaised {
  group: string;
  count: number;
  shared: number;
}

// What the reviewer can do from their review
export interface ReviewDoing {
  open: (note: ReviewNote) => void;
  consider: (topic: string, considered: boolean) => Promise<void>;
  makeIssue: (note: ReviewNote, text: string, severity?: string, topic?: string, nature?: Nature, citation?: string)
  => Promise<void>;
  dismiss: (note: ReviewNote) => Promise<void>;
  undismiss: (note: ReviewNote) => Promise<void>;
  // PRETOTYPE: with the policy it rests on, and the standard question it was raised from, by path
  addIssue: (topic: string | undefined, text: string, severity?: string, nature?: Nature,
    from?: { citation?: string; standard?: string }) => Promise<void>;
  // PRETOTYPE: a policy given, empty or not, replaces the one it had
  editIssue: (note: ReviewNote, text: string, severity?: string, topic?: string, nature?: Nature, citation?: string)
  => Promise<void>;
  // PRETOTYPE: what the reviewer's new issues are unless they say otherwise, as their group usually asks
  defaultNature: Nature;
  removeIssue: (note: ReviewNote) => Promise<void>;
  reply: (note: ReviewNote, text: string) => Promise<void>;
  editReply: (reply: string, text: string) => Promise<void>;
  removeReply: (reply: string) => Promise<void>;
  // Where another group's issues are, by the group's name
  showOthers: (group: string) => void;
  decision?: DecisionActions;
  // PRETOTYPE: what the cards beside the page write with, as the notes' do
  actions: ReviewActions;
}

export interface DecisionActions {
  // Whether the decision waits on the reviewer; when it does not, there is nothing to decide
  waiting: boolean;
  // What the reviewer last decided, as a sentence, and the letter they sent with it, to read again
  decided?: string;
  outcome?: string;
  readLetter?: () => void;
  // PRETOTYPE: none for the REB coordinator, whose letter goes from its own mode
  send?: () => void;
  // PRETOTYPE: none for the Chair, who decides in the letter's own mode
  approve?: () => void;
  // PRETOTYPE: asking the study team questions while the study stays in review, and why nothing can be asked now
  ask?: () => void;
  askBlocked?: string;
  // PRETOTYPE: the REB's Letter of Review, opened in its own mode: drafted while it can be sent, or else opened to read,
  // saying how many issues it makes
  letter?: { label: string; issues: number; onOpen: () => void };
  approveBlocked?: string;
  // PRETOTYPE: what asking the study team is called, a request for changes or a message, and deciding, approving or,
  // for a group consulting for the approving ones, finishing its review
  sendLabel: string;
  // Why there is nothing to send, as when every issue is resolved
  sendBlocked?: string;
  approveLabel: string;
  board?: () => void;
  // PRETOTYPE: why no decision can be taken from here now, as while reading an older version
  blocked?: string;
}

interface ReviewProps {
  // PRETOTYPE: the submission's conversations: with the study team, and among the reviewers
  conversations?: ReviewNote[];
  risks: RiskReview[];
  unfiled: ReviewNote[];
  issueCount: number;
  // The reviewer group whose risks these are, by its short name; none when the reviewer weighs several groups' risks
  group?: string;
  others: OthersRaised[];
  about: (note: ReviewNote) => string;
  doing: ReviewDoing;
}

// Most serious first; what has no severity, as a question or a suggestion, after
const rankOf = (note: ReviewNote) => {
  const at = SEVERITIES.indexOf(severityShown(note) as typeof SEVERITIES[number]);
  return at < 0 ? SEVERITIES.length : at;
};
const bySeverity = (notes: ReviewNote[]) => notes.toSorted((one, other) => rankOf(one) - rankOf(other));

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
// PRETOTYPE: what the issues are called, the reviewer group's they are, theirs and their colleagues', or else the
// reviewer's own
const issuesName = (group?: string) => (group ? `${group} issues` : "Your issues");
const IssuesName = createContext("Your issues");

// The risk an issue is filed under, none when it is left empty
const filed = (topic?: string) => (topic === "" ? undefined : topic);

// What is under a risk, kind by kind, as the contents count what is in a part: the AI's open concerns, the answers the
// protocol contradicts, the reviewer's issues; and the same said in words
// PRETOTYPE: the issues' with how serious the most serious of them is, if any is a required change
function countsOf(risk: RiskReview): { kind: NoteKind; count: number; worst?: string }[] {
  const worst = bySeverity(risk.issues.filter(issue => !issue.done)).map(severityShown).at(0);
  return ([ [ "aiIssue", risk.aiOpen.length ], [ "contradiction", risk.mismatches.length ],
    [ "issue", risk.issues.length ] ] as const).filter(([ , count ]) => count > 0)
    .map(([ kind, count ]) => ({ kind, count, ...kind === "issue" && worst ? { worst: IMPORTANCE_NAMES[worst] } : {} }));
}

const COUNTED: Record<string, [ string, string ]> = { aiIssue: [ "open AI concern", "open AI concerns" ],
  contradiction: [ "AI-found mismatch", "AI-found mismatches" ], issue: [ "issue", "issues" ] };

// From how wide the review lays out its risks down the side, the one chosen beside them, rather than one under another
const WIDE = 700;

// PRETOTYPE. The reviewer's review, in a tab of the panel beside whatever they are reading, as the risks their group
// weighs: for each, what the schema says to look at, what the AI pre-review made of it and everything it raised under
// it, the answers the protocol contradicts, the reviewer's own issues, and whether they have considered it, counted at
// the top. Issues can be added under a risk without pointing at an answer or a passage; the AI's concerns made issues
// of or dismissed, and dismissals taken back. Narrow, the risks open one at a time, one under another; given the room,
// dragged wider or over the whole workspace, they are listed down the side, with what cuts across them, the AI
// pre-review and all the reviewer's issues, as tables, the one chosen read in full beside them. At the bottom, the
// decision.
export default function ReviewPanel(props: ReviewProps & {
  // Whether it is shown over the whole workspace, rather than beside the page
  full: boolean;
  onFull: (full: boolean) => void;
  // Whether it heads itself with the way to show it over the whole workspace or back, rather than its tab doing so
  headed?: boolean;
  // PRETOTYPE: the REB's Letter of Review, drawn from the reviewer's issues, opened in its own mode from the decision
  // bar; none for the groups that send their issues without one
  letter?: LetterWriting;
  // PRETOTYPE: what a mark on the page led to, by note path, to open where the review lists it and point it out
  reveal?: { id: string; at: number };
  // Where the entry opened is kept in the browser, for the review to open on it again, such as one per submission
  storedAs: string;
  // PRETOTYPE: whether the contents are folded away, laid out side by side, to a strip down the review's side
  listFolded: boolean;
  onListFolded: (folded: boolean) => void;
}) {
  const { risks, doing, full, onFull, letter, reveal } = props;
  // The risk opened or, laid out wide, the page chosen, kept from one layout to the other, and from one visit to the
  // next; one no longer there, such as a risk the schema dropped, is forgotten
  const [ stored, setStored ] = useStoredSetting<string | null>(props.storedAs, null, isEntry);
  // PRETOTYPE: what the review is listed by, who raised what or the risks, kept from one review to the next
  const [ grouping, setGrouping ] = useStoredSetting<Grouping>("iap.review.grouping", "source", isGrouping);
  const bySource = grouping === "source";
  const library = hasLibrary(risks);
  const known = [ SUMMARY, ...(props.conversations?.length ?? 0) > 0 ? [ CONVERSATIONS ] : [],
    ...bySource ? [ AI_TAB, ...library ? [ LIBRARY ] : [], ALL_ISSUES ]
      : [ ...risks.map(one => one.topic.path), UNFILED ] ];
  const chosen = stored !== null && known.includes(stored) ? stored : undefined;
  const setChosen = (entry: string | undefined) => setStored(entry ?? null);
  // A mark followed opens the entry listing it, set as the mark is followed, as React adjusts state to a prop. By
  // source, the reviewer's issues or else the AI pre-review; by risk, the risk it is under, Other for an issue filed
  // under none, or else the AI pre-review
  const entryHolding = (id: string) => {
    if (bySource) {
      return [ ...risks.flatMap(one => one.issues), ...props.unfiled ].some(note => note.id === id) ? ALL_ISSUES
        : AI_TAB;
    }
    return risks.find(risk => [ ...risk.aiOpen, ...risk.aiSettled, ...risk.issues,
      ...risk.mismatches.map(one => one.evidence) ].some(note => note.id === id))?.topic.path
      ?? (props.unfiled.some(note => note.id === id) ? UNFILED : AI_TAB);
  };
  // A note pointed out where the review lists it, once it is there
  const pulseNote = (id: string) => {
    const escaped = CSS.escape(id);
    pulseWhenThere(() => document.querySelector<HTMLElement>(
      `[data-review-panel] [data-note="${escaped}"], [data-review-panel] [role="row"][data-id="${escaped}"]`), "center");
  };
  // PRETOTYPE: from the issue library to what raised one of its questions, the AI's finding or the reviewer's issue
  const openNote = (id: string) => {
    setChosen(entryHolding(id));
    pulseNote(id);
  };
  // PRETOTYPE: the way to the reviewer's issue that matches, as one made of a finding, once it is there
  const showIssue = (find: (issue: ReviewNote) => boolean) => issueShower(risks, props.unfiled, openNote, find);
  const [ revealed, setRevealed ] = useState(reveal);
  if (reveal !== revealed) {
    setRevealed(reveal);
    if (reveal) {
      setChosen(entryHolding(reveal.id));
    }
  }
  useEffect(() => {
    if (reveal) {
      const escaped = CSS.escape(reveal.id);
      pulseWhenThere(() => document.querySelector<HTMLElement>(
        `[data-review-panel] [data-note="${escaped}"], [data-review-panel] [role="row"][data-id="${escaped}"]`),
      "center");
    }
  }, [ reveal ]);
  const [ root, setRoot ] = useState<HTMLDivElement | null>(null);
  const compact = useNarrowerThan(root, WIDE);
  const wide = full || !compact;
  // PRETOTYPE: beside the page, what the review lists is searched by what it says, as its tables were; each entry
  // says how many it holds that match
  const [ query, setQuery ] = useState("");
  const searching = query.trim() !== "";
  const found = (note: ReviewNote) => !searching || matches(query, note.text, note.suggestion, props.about(note),
    note.topic, note.citation, note.nature && NATURE_NAMES[note.nature], severityShown(note));
  const aiOpen = aiOpenOf(risks).filter(found);
  const aiSettled = aiSettledOf(risks).filter(found);
  const issues = bySeverity([ ...risks.flatMap(one => one.issues), ...props.unfiled ]).filter(found);
  const libraryFound = libraryRows(risks, [ ...risks.flatMap(one => one.issues), ...props.unfiled ])
    .filter(row => !searching || matches(query, row.text, row.risk, row.citation));
  const counted = (label: string, all: number, matching: number) => `${label} (${searching ? `${matching} found` : all})`;
  // Showing where something was raised brings the page back beside the review
  const show = (note: ReviewNote) => {
    onFull(false);
    doing.open(note);
  };

  const panel = (
    <Box ref={setRoot} data-review-panel sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {(props.headed ?? true) && <Stack direction="row" sx={{ alignItems: "center", gap: 2, pl: 1.5, pr: 0.5, py: 1,
        ...wide ? { borderBottom: 1, borderColor: "divider" } : {} }}>
        {/* Over the workspace, where the tabs naming it are hidden */}
        {full && !compact && <Typography variant="panelTitle">Review</Typography>}
        <Box sx={{ flex: 1 }} />
        {/* Over the whole workspace, the submission folded beside it, Esc and the browser's Back also take it back */}
        <Tooltip disableInteractive title={full ? "Back beside the page" : "Open over the whole workspace"}
          placement="left">
          <IconButton size="small" onClick={() => onFull(!full)}
            aria-label={full ? "Show the review beside the page" : "Show the review over the whole workspace"}>
            {full ? <CloseFullscreenOutlined fontSize="small" /> : <OpenInFullOutlined fontSize="small" />}
          </IconButton>
        </Tooltip>
      </Stack>}
      {wide ? <WideReview {...props} chosen={chosen} onChosen={setChosen} row={!compact} roomy={full}
        onShow={show} onOpenNote={openNote} grouping={grouping} onGrouping={setGrouping} />
        : <>
          <GroupingSwitch grouping={grouping} onGrouping={setGrouping} />
          {bySource && (
            <TextField
              size="small" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the review"
              sx={{ px: 1.5, pb: 1, flexShrink: 0 }}
              slotProps={{ htmlInput: { "aria-label": "Search the review" }, input: {
                startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment>,
              } }}
            />
          )}
          {/* An open entry's name stays at the top, which the fade would hide */}
          <PanelBody fadeTop={chosen === undefined}>
            {/* The entries the whole review lists, unfolding in place */}
            {(props.conversations?.length ?? 0) > 0 && (
              <Box sx={{ borderTop: 1, borderColor: "divider", ...openSx(chosen === CONVERSATIONS) }}>
                <PanelEntry open={chosen === CONVERSATIONS}
                  onClick={() => setChosen(chosen === CONVERSATIONS ? undefined : CONVERSATIONS)}
                  icon={<QuestionAnswerOutlined sx={{ fontSize: "1rem", color: "primary.main" }} />}>
                  <ConversationsName conversations={props.conversations ?? []} />
                </PanelEntry>
                {chosen === CONVERSATIONS && (
                  <Box sx={{ px: 1.5, pb: 1.5 }}>
                    <Conversations conversations={props.conversations ?? []} actions={doing.actions}
                      about={props.about} onShow={show} />
                  </Box>
                )}
              </Box>
            )}
            {bySource ? <>
              <Box sx={{ borderTop: 1, borderColor: "divider", ...openSx(chosen === AI_TAB) }}>
                <PanelEntry open={chosen === AI_TAB} onClick={() => setChosen(chosen === AI_TAB ? undefined : AI_TAB)}
                  icon={<AutoAwesomeOutlined sx={{ fontSize: "1rem", color: "assistant.main" }} />}>
                  <Typography variant="body2" sx={{ color: "assistant.main", fontWeight: "fontWeightMedium" }}>
                    {counted("AI pre-review", openFindingsOf(risks), aiOpen.length)}
                  </Typography>
                </PanelEntry>
                {chosen === AI_TAB && (
                  <Box sx={{ px: 1.5, pb: 1.5 }}>
                    <AiCards open={aiOpen} settled={aiSettled} actions={doing.actions} about={props.about}
                      onShow={show} empty={searching ? "Nothing open matches" : undefined}
                      mismatched={note => mismatchOf(risks, note.id)?.mismatch}
                      onShowIssue={note => showIssue(issue => issue.from === note.id)} />
                  </Box>
                )}
              </Box>
              {library && (
                <Box sx={{ borderTop: 1, borderColor: "divider", ...openSx(chosen === LIBRARY) }}>
                  <PanelEntry open={chosen === LIBRARY}
                    onClick={() => setChosen(chosen === LIBRARY ? undefined : LIBRARY)}
                    icon={<LibraryBooksOutlined sx={{ fontSize: "1rem", color: "primary.main" }} />}>
                    {searching ? (
                      <Typography variant="body2" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>
                        {counted("Issue library", 0, libraryFound.filter(row => row.status === "open").length)}
                      </Typography>
                    ) : <LibraryName {...props} />}
                  </PanelEntry>
                  {chosen === LIBRARY && (
                    <Box sx={{ px: 1.5, pb: 1.5 }}>
                      <LibraryCards rows={libraryFound} empty={searching ? "No open question matches" : undefined}
                        onOpen={openNote} onRaise={(row, text, severity, topic, nature, citation) =>
                          doing.addIssue(filed(topic), text, severity, nature,
                            { citation, standard: row.entry.path })} />
                    </Box>
                  )}
                </Box>
              )}
              <Box sx={{ borderTop: 1, borderColor: "divider", ...openSx(chosen === ALL_ISSUES) }}>
                <PanelEntry open={chosen === ALL_ISSUES}
                  onClick={() => setChosen(chosen === ALL_ISSUES ? undefined : ALL_ISSUES)}
                  icon={<RateReviewOutlined sx={{ fontSize: "1rem", color: "issue.main" }} />}>
                  <Typography variant="body2" sx={{ color: "issue.main", fontWeight: "fontWeightMedium" }}>
                    {counted(issuesName(props.group), props.issueCount, issues.length)}
                  </Typography>
                </PanelEntry>
                {chosen === ALL_ISSUES && (
                  <Box sx={{ px: 1.5, pb: 1.5 }}>
                    <IssueCards issues={issues} empty={searching ? "No issue matches" : undefined}
                      actions={doing.actions} about={props.about} onShow={show}
                      onAdd={(text, severity, topic, nature, citation) =>
                        doing.addIssue(filed(topic), text, severity, nature, { citation })} />
                  </Box>
                )}
              </Box>
            </> : <>
              <RisksLabel risks={risks} group={props.group} lettered={Boolean(letter)} dense />
              {risks.map(risk => (
                <Box key={risk.topic.path}
                  sx={{ borderTop: 1, borderColor: "divider", ...openSx(chosen === risk.topic.path) }}>
                  <RiskHeading
                    risk={risk} doing={doing} open={chosen === risk.topic.path}
                    onClick={() => setChosen(chosen === risk.topic.path ? undefined : risk.topic.path)}
                  />
                  {chosen === risk.topic.path && (
                  // Under the risk's name: past its caret and its icon's slot, as PanelEntry lays them out
                    <Box sx={{ pl: 6.5, pr: 1.5, pb: 1.25 }}>
                      <RiskDetail risk={risk} dense about={props.about} doing={doing} onShow={show}
                        onShowIssue={showIssue} />
                    </Box>
                  )}
                </Box>
              ))}
              <Box sx={{ borderTop: 1, borderColor: "divider", ...openSx(chosen === UNFILED) }}>
                <PanelEntry open={chosen === UNFILED}
                  onClick={() => setChosen(chosen === UNFILED ? undefined : UNFILED)}>
                  <OtherName count={props.unfiled.length} counted={chosen !== UNFILED} />
                </PanelEntry>
                {chosen === UNFILED && (
                  <Box sx={{ px: 1.5, pb: 1.5 }}>
                    <IssueCards issues={bySeverity(props.unfiled)} actions={doing.actions} about={props.about}
                      onShow={show} onAdd={(text, severity, topic, nature, citation) =>
                        doing.addIssue(filed(topic), text, severity, nature, { citation })} />
                  </Box>
                )}
              </Box>
            </>}
            <Others others={props.others} doing={doing} />
          </PanelBody>
        </>}
      <Decision decision={doing.decision} wide={wide} />
    </Box>
  );
  return <IssuesName.Provider value={issuesName(props.group)}>{panel}</IssuesName.Provider>;
}

// The review laid out wide: the risks down the side, after what cuts across them, the AI pre-review and the reviewer's
// issues; the one chosen read in full beside them, a risk with what its schema says to look at. Too narrow for that,
// as on a phone, the list goes above the page
function WideReview(props: ReviewProps & {
  chosen: string | undefined;
  onChosen: (page: string) => void;
  row: boolean;
  // Whether it has the whole workspace, which gives the list more room
  roomy: boolean;
  onShow: (note: ReviewNote) => void;
  letter?: LetterWriting;
  listFolded: boolean;
  onListFolded: (folded: boolean) => void;
  onFull: (full: boolean) => void;
  onOpenNote: (id: string) => void;
  grouping: Grouping;
  onGrouping: (grouping: Grouping) => void;
}) {
  const { risks, doing, row, onShow, letter } = props;
  const bySource = props.grouping === "source";
  // PRETOTYPE: laid out side by side, the contents can be folded away, to give its page the room, as for the letter
  // beside a document
  const folded = row && props.listFolded;
  const setListFolded = props.onListFolded;
  const [ sideElement, setSideElement ] = useState<HTMLDivElement | null>(null);
  const sideEdges = useScrollEdges(sideElement);
  // PRETOTYPE: until the reviewer has chosen a page, where the review stands
  const chosen = props.chosen ?? SUMMARY;
  const setChosen = props.onChosen;
  const openFindings = openFindingsOf(risks);
  const risk = risks.find(one => one.topic.path === chosen);
  const entrySx = (page: string) => ({ display: "flex", justifyContent: "flex-start", gap: 0.75, width: "100%",
    textAlign: "start", px: 2, py: 1, borderTop: 1, borderColor: "divider",
    bgcolor: chosen === page ? "background.paper" : undefined }) as const;
  // The entry chosen, and, when it has scrolled out of the list, the edge it left by, where a copy of it stays pinned,
  // as the contents keep the part being read
  const [ chosenElement, setChosenElement ] = useState<HTMLElement | null>(null);
  const [ pinned, setPinned ] = useState<"above" | "below">();
  useEffect(() => {
    if (!chosenElement || !sideElement) {
      return undefined;
    }
    const observer = new IntersectionObserver(([ seen ]) => setPinned(seen.isIntersecting ? undefined
      : seen.boundingClientRect.top < (seen.rootBounds?.top ?? 0) ? "above" : "below"), { root: sideElement });
    observer.observe(chosenElement);
    return () => observer.disconnect();
  }, [ chosenElement, sideElement ]);
  const chosenRef = (page: string) => (chosen === page ? setChosenElement : undefined);
  // What the pinned copy says: the entry's mark and name, without what it counts
  const chosenName = chosen === SUMMARY ? (
    <>
      <SpaceDashboardOutlined sx={{ fontSize: "1rem", color: "primary.main" }} />
      <Typography variant="body2" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>Summary</Typography>
    </>
  ) : chosen === AI_TAB ? (
    <>
      <AutoAwesomeOutlined sx={{ fontSize: "1rem", color: "assistant.main" }} />
      <Typography variant="body2" sx={{ color: "assistant.main", fontWeight: "fontWeightMedium" }}>
        AI pre-review ({openFindings})
      </Typography>
    </>
  ) : chosen === ALL_ISSUES ? (
    <>
      <RateReviewOutlined sx={{ fontSize: "1rem", color: "issue.main" }} />
      <Typography variant="body2" sx={{ color: "issue.main", fontWeight: "fontWeightMedium" }}>
        {issuesName(props.group)} ({props.issueCount})
      </Typography>
    </>
  ) : chosen === LIBRARY ? (
    <>
      <LibraryBooksOutlined sx={{ fontSize: "1rem", color: "primary.main" }} />
      <LibraryName {...props} />
    </>
  ) : (
    <>
      <Box sx={{ width: "1rem", flexShrink: 0, color: "text.secondary" }}>
        {risk?.considered && <CheckOutlined titleAccess="Considered" sx={{ fontSize: "1rem", display: "block" }} />}
      </Box>
      <Typography variant="body2" sx={{ color: risk?.considered ? "text.secondary" : "primary.main",
        fontWeight: "fontWeightMedium" }}>
        {risk?.topic.label ?? "Other"}
      </Typography>
    </>
  );
  const pinnedEntry = pinned && (
    <ButtonBase
      aria-label="Scroll the list to the entry shown" onClick={() => chosenElement?.scrollIntoView({ block: "nearest",
        behavior: "smooth" })}
      sx={theme => ({ ...entrySx(chosen), borderTop: "none", alignItems: "center", position: "relative", zIndex: 1,
        boxShadow: theme.shadows[3] })}
    >
      {chosenName}
      <Box sx={{ flex: 1 }} />
      {pinned === "above"
        ? <ArrowUpwardOutlined fontSize="small" sx={{ color: "text.secondary" }} />
        : <ArrowDownwardOutlined fontSize="small" sx={{ color: "text.secondary" }} />}
    </ButtonBase>
  );
  return (
    <Stack direction={row ? "row" : "column"} sx={{ flex: 1, minHeight: 0 }}>
      {/* Folded, a strip down its side brings the contents back, as the submission's own contents fold */}
      {folded && (
        <FoldedContents label="Review contents" openLabel="Show the review contents" inset
          onOpen={() => setListFolded(false)} />
      )}
      {!folded && (
        <Stack sx={{ width: row ? (props.roomy ? 340 : 280) : undefined, flexShrink: 0, minHeight: 0,
          maxHeight: row ? undefined : 240, position: "relative" }}>
          {/* PRETOTYPE: laid out side by side, the button folding the list away at the end of the switch's line */}
          <Stack direction="row" sx={{ alignItems: "center", pr: row ? 0.5 : 0 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <GroupingSwitch grouping={props.grouping} onGrouping={props.onGrouping} />
            </Box>
            {row && <FoldButton side="left" label="Hide the review contents" onClick={() => setListFolded(true)} />}
          </Stack>
          {pinned === "above" && pinnedEntry}
          {/* No scrollbar between the list and the page beside it, as in the contents panel: the fade says there is more */}
          <Box ref={setSideElement} sx={{ flex: 1, minHeight: 0, overflowY: "auto", scrollbarWidth: "none",
            maskImage: fadeEdges(sideEdges) }}>
            <ButtonBase ref={chosenRef(SUMMARY)} onClick={() => setChosen(SUMMARY)} sx={entrySx(SUMMARY)}>
              <SpaceDashboardOutlined sx={{ fontSize: "1rem", color: "primary.main" }} />
              <Typography variant="body2" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>
                Summary
              </Typography>
            </ButtonBase>
            {bySource ? <>
              <ButtonBase ref={chosenRef(AI_TAB)} onClick={() => setChosen(AI_TAB)} sx={entrySx(AI_TAB)}>
                <AutoAwesomeOutlined sx={{ fontSize: "1rem", color: "assistant.main" }} />
                <Typography variant="body2" sx={{ color: "assistant.main", fontWeight: "fontWeightMedium" }}>
                  AI pre-review ({openFindings})
                </Typography>
              </ButtonBase>
              {hasLibrary(risks) && (
                <ButtonBase ref={chosenRef(LIBRARY)} onClick={() => setChosen(LIBRARY)} sx={entrySx(LIBRARY)}>
                  <LibraryBooksOutlined sx={{ fontSize: "1rem", color: "primary.main" }} />
                  <LibraryName {...props} />
                </ButtonBase>
              )}
              <ButtonBase ref={chosenRef(ALL_ISSUES)} onClick={() => setChosen(ALL_ISSUES)} sx={entrySx(ALL_ISSUES)}>
                <RateReviewOutlined sx={{ fontSize: "1rem", color: "issue.main" }} />
                <Typography variant="body2" sx={{ color: "issue.main", fontWeight: "fontWeightMedium" }}>
                  {issuesName(props.group)} ({props.issueCount})
                </Typography>
              </ButtonBase>
            </> : <>
              <RisksLabel risks={risks} group={props.group} lettered={Boolean(letter)} />
              {risks.map(one => (
                <Box key={one.topic.path} ref={chosenRef(one.topic.path)} sx={{ borderTop: 1, borderColor: "divider",
                  bgcolor: chosen === one.topic.path ? "background.paper" : undefined }}>
                  {/* Lined up with the entries over them, a tick where they have an icon, once the risk is considered */}
                  <ButtonBase onClick={() => setChosen(one.topic.path)} sx={{ ...entrySx(one.topic.path),
                    borderTop: "none", alignItems: "flex-start", bgcolor: undefined }}>
                    <Box sx={{ width: "1rem", flexShrink: 0, color: "text.secondary", mt: 0.25 }}>
                      {one.considered && <CheckOutlined titleAccess="Considered" sx={{ fontSize: "1rem", display: "block" }} />}
                    </Box>
                    <RiskName risk={one} />
                  </ButtonBase>
                </Box>
              ))}
              <ButtonBase ref={chosenRef(UNFILED)} onClick={() => setChosen(UNFILED)} sx={entrySx(UNFILED)}>
                <Box sx={{ width: "1rem", flexShrink: 0 }} />
                <OtherName count={props.unfiled.length} />
              </ButtonBase>
            </>}
            <Others others={props.others} doing={doing} />
          </Box>
          {pinned === "below" && pinnedEntry}
        </Stack>
      )}
      <Box sx={{ flex: 1, minWidth: 0, overflowY: "auto", px: { xs: 2, md: 3 }, py: 2.5, containerType: "inline-size",
        bgcolor: "background.paper", borderTop: 3, borderTopColor: bandOf(chosen) }}>
        {chosen === SUMMARY && (
          <ReviewSummary
            risks={risks} unfiled={props.unfiled} issuesName={issuesName(props.group)} openFindings={openFindings}
            settledFindings={risks.reduce((sum, one) => sum + one.aiSettled.length, 0)}
            libraryOpen={hasLibrary(risks) ? libraryRows(risks, [ ...risks.flatMap(one => one.issues),
              ...props.unfiled ]).filter(one => one.status === "open").length : undefined}
            together={Boolean(doing.actions.together)} onLetter={doing.decision?.letter?.onOpen}
            onEntry={entry => {
              props.onGrouping("source");
              setChosen(entry);
            }}
            onRisk={path => {
              props.onGrouping("risk");
              setChosen(path);
            }}
          />
        )}
        {risk && (
          <Stack spacing={2}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <Typography variant="h6" component="h3" sx={{ flex: 1 }}>{risk.topic.label}</Typography>
              <ConsideredCheck labelled risk={risk} doing={doing} />
            </Stack>
            <RiskDetail risk={risk} about={props.about} doing={doing} onShow={onShow}
              onShowIssue={find => issueShower(risks, props.unfiled, props.onOpenNote, find)} />
          </Stack>
        )}
        {chosen === AI_TAB && (
          <AiPreReview {...props} onShow={onShow} heading={<>
            <AutoAwesomeOutlined sx={{ color: "assistant.main" }} />
            <Typography variant="h6" component="h3" sx={{ flex: 1, color: "assistant.main" }}>AI pre-review</Typography>
          </>} />
        )}
        {chosen === ALL_ISSUES && (
          <AllIssues {...props} onShow={onShow} heading={<>
            <RateReviewOutlined sx={{ color: "issue.main" }} />
            <Typography variant="h6" component="h3" sx={{ flex: 1, color: "issue.main" }}>
              {issuesName(props.group)}
            </Typography>
          </>} />
        )}
        {chosen === LIBRARY && (
          <IssueLibrary {...props} onOpenNote={props.onOpenNote} heading={<>
            <LibraryBooksOutlined sx={{ color: "primary.main" }} />
            <Typography variant="h6" component="h3" sx={{ flex: 1 }}>Issue library</Typography>
          </>} />
        )}
        {chosen === UNFILED && (
          // As a risk's page is: its name over its issues
          <Stack spacing={2}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <Typography variant="h6" component="h3" sx={{ flex: 1 }}>Other</Typography>
            </Stack>
            <OtherIssues {...props} onShow={onShow} />
          </Stack>
        )}
      </Box>
    </Stack>
  );
}

const UNFILED = "unfiled";

// PRETOTYPE: the conversations' entry, saying how many wait on the reviewers and how many they have not read
function ConversationsName({ conversations }: { conversations: ReviewNote[] }) {
  const waiting = conversations.filter(one => one.waitingOnUs && !one.done).length;
  const unread = conversations.filter(one => one.unread).length;
  return (
    <Typography variant="body2" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>
      {`Conversations (${String(conversations.length)})`}
      {(waiting > 0 || unread > 0) && (
        <Box component="span" sx={{ color: "text.secondary", fontWeight: "fontWeightRegular" }}>
          {[ waiting > 0 && ` · ${String(waiting)} waiting on you`, unread > 0 && ` · ${String(unread)} unread` ]
            .filter(Boolean).join("")}
        </Box>
      )}
    </Typography>
  );
}

// PRETOTYPE: the submission's conversations, those waiting on the reviewers, the ones still open, or those resolved,
// each a card as everywhere else, opening in place
const CONVERSATION_FILTERS = [ [ "waiting", "Waiting on you" ], [ "open", "Open" ], [ "resolved", "Resolved" ] ] as const;
type ConversationFilter = typeof CONVERSATION_FILTERS[number][0];

function Conversations({ conversations, actions, about, onShow }: {
  conversations: ReviewNote[];
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
}) {
  const [ filter, setFilter ] = useState<ConversationFilter>(
    conversations.some(one => one.waitingOnUs && !one.done) ? "waiting" : "open");
  const shown = conversations.filter(one => (filter === "resolved" ? Boolean(one.done)
    : !one.done && (filter === "open" || one.waitingOnUs)));
  return (
    <Stack spacing={1}>
      <ToggleButtonGroup exclusive size="small" value={filter} aria-label="Which conversations"
        onChange={(_event, next: ConversationFilter | null) => next && setFilter(next)}>
        {CONVERSATION_FILTERS.map(([ value, label ]) => (
          <ToggleButton key={value} value={value} sx={{ textTransform: "none", py: 0.25 }}>{label}</ToggleButton>
        ))}
      </ToggleButtonGroup>
      {shown.length > 0 ? <ReviewCards notes={shown} actions={actions} about={about} onShow={onShow} />
        : <EmptyBox>{filter === "waiting" ? "Nothing waits on you" : "None"}</EmptyBox>}
    </Stack>
  );
}
const SUMMARY = "summary";
// PRETOTYPE: the colour along the top of a page, its source's, as its name in the list is
const bandOf = (page: string) => (page === AI_TAB ? "assistant.main" : page === ALL_ISSUES ? "issue.main"
  : page === SUMMARY ? "transparent" : "primary.main");
const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const isEntry = (value: unknown): value is string | null => typeof value === "string" || value === null;
const ALL_ISSUES = "all";
const AI_TAB = "ai";
const CONVERSATIONS = "conversations";
const LIBRARY = "library";

// PRETOTYPE: what the review lists its entries by: who raised what, the AI, the issue library and the reviewer, or the
// risks, each with what each of them raised under it
type Grouping = "source" | "risk";
const isGrouping = (value: unknown): value is Grouping => value === "source" || value === "risk";

function GroupingSwitch({ grouping, onGrouping }: { grouping: Grouping; onGrouping: (grouping: Grouping) => void }) {
  return (
    <ToggleButtonGroup
      exclusive fullWidth size="small" value={grouping} aria-label="List the review"
      onChange={(_event, value: Grouping | null) => value && onGrouping(value)}
      sx={{ px: 1.5, py: 1, flexShrink: 0, "& .MuiToggleButton-root": { py: 0.25, textTransform: "none" } }}
    >
      <Tooltip describeChild disableInteractive title="The AI pre-review, the issue library and your issues">
        <ToggleButton value="source">By source</ToggleButton>
      </Tooltip>
      <Tooltip describeChild disableInteractive title="Your risks to consider, with what each source raised under them">
        <ToggleButton value="risk">By risk</ToggleButton>
      </Tooltip>
    </ToggleButtonGroup>
  );
}

// PRETOTYPE: whether the reviewer's risks have standard questions, as only the REB's do so far
const hasLibrary = (risks: RiskReview[]) => risks.some(one => (one.topic.standards?.length ?? 0) > 0);

// The issue library's entry, counting the standard questions nobody has raised yet
function LibraryName({ risks, unfiled }: ReviewProps) {
  const open = libraryRows(risks, [ ...risks.flatMap(one => one.issues), ...unfiled ])
    .filter(row => row.status === "open").length;
  return (
    <Typography variant="body2" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>
      Issue library ({open})
    </Typography>
  );
}

// PRETOTYPE: the REB's issue library, every standard question of the reviewer's risks, those nobody has raised first
function IssueLibrary({ risks, unfiled, doing, heading, trailing, onOpenNote, fitRows = false }: ReviewProps & {
  // Where what raised a question is listed in the review
  onOpenNote: (id: string) => void;
  heading?: ReactNode;
  trailing?: ReactNode;
  fitRows?: boolean;
}) {
  const [ withRaised, setWithRaised ] = useStoredSetting("iap.review.libraryShowRaised", false, isFlag);
  // PRETOTYPE: what was raised on this visit stays in its place, saying so, until the table is left
  const [ recent, setRecent ] = useState(new Set<string>());
  const rows = libraryRows(risks, [ ...risks.flatMap(one => one.issues), ...unfiled ]);
  const grid = (
    <LibraryGrid rows={withRaised ? rows : rows.filter(row => row.status === "open" || recent.has(row.id))}
      fitRows={fitRows} doing={doing} onOpen={onOpenNote}
      onRaised={id => setRecent(current => new Set([ ...current, id ]))} />
  );
  return (
    <Stack spacing={fitRows ? 1 : 2} sx={fitRows ? undefined : { height: "100%", minHeight: 360 }}>
      <Stack direction="row" sx={{ alignItems: "center", columnGap: 2, flexWrap: "wrap" }}>
        {heading}
        <FormControlLabel label="Show raised"
          control={<Switch size={fitRows ? "small" : "medium"} checked={withRaised}
            onChange={event => setWithRaised(event.target.checked)} />} />
        {trailing}
      </Stack>
      {fitRows ? grid : <Box sx={{ flex: 1, minHeight: 0 }}>{grid}</Box>}
    </Stack>
  );
}

// Before the risks, what they are, how many are ticked off as considered, and what ticking one off means
function RisksLabel({ risks, group, lettered = false, dense = false }: {
  risks: RiskReview[];
  group?: string;
  // Whether the reviewer's issues go into a Letter of Review
  lettered?: boolean;
  dense?: boolean;
}) {
  const considered = risks.filter(risk => risk.considered).length;
  return (
    <Box sx={{ borderTop: 1, borderColor: "divider", px: dense ? 1.5 : 2, pt: 1.5, pb: 1 }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
        <Typography variant="body2" component="h3" sx={{ fontWeight: "fontWeightMedium" }}>
          {group ? `${group} risks to consider` : "Your risks to consider"}
        </Typography>
        <Tooltip disableInteractive placement="right" title={"Your reviewer group's list of what to check in this "
          + `submission. Issues you file under a risk ${lettered ? "go into your Letter of Review"
            : "go to the study team when you request changes"}, and approving reminds you of any risk not yet ticked.`}>
          <InfoOutlined aria-label="About the risks" sx={{ fontSize: "1rem", color: "text.secondary" }} />
        </Tooltip>
        <Typography variant="caption" sx={{ ml: "auto", color: "text.secondary", whiteSpace: "nowrap" }}>
          {considered} of {risks.length} considered
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate" value={risks.length ? considered / risks.length * 100 : 0}
        aria-label="Risks considered" sx={{ my: 0.75, borderRadius: 1 }}
      />
      <Typography variant="caption" component="p" sx={{ color: "text.secondary" }}>
        Tick each risk once you&apos;ve considered it, whether or not you raise an issue.
      </Typography>
    </Box>
  );
}

// What the AI found that is still open: its concerns, and its mismatches, an answer two risks draw on counted once
function openFindingsOf(risks: RiskReview[]): number {
  return risks.reduce((sum, one) => sum + one.aiOpen.length, 0)
    + new Set(risks.flatMap(one => one.mismatches.map(mismatch => mismatch.evidence.id))).size;
}

// PRETOTYPE: an issue made of an answer the protocol contradicts, in the words a note's card prepares: what each says,
// and where, asking the study team to make them agree; and the mismatch an AI finding is, with the risk it is under
function mismatchIssue(mismatch: Mismatch): string {
  const page = mismatch.evidence.passage?.page;
  return `"${mismatch.question}" is answered ${mismatch.answer}, but the protocol says ${mismatch.protocol}`
    + `${page ? ` (page ${page})` : ""}. Please make them agree, or explain why they differ.`;
}
// PRETOTYPE: the way to the reviewer's issue that matches, once it is there, as the issue made of a finding
function issueShower(risks: RiskReview[], unfiled: ReviewNote[], open: (id: string) => void,
  find: (issue: ReviewNote) => boolean): (() => void) | undefined {
  const issue = [ ...risks.flatMap(one => one.issues), ...unfiled ].find(find);
  return issue && (() => open(issue.id));
}
function mismatchOf(risks: RiskReview[], id: string): { mismatch: Mismatch; topic: string } | undefined {
  return risks.flatMap(risk => risk.mismatches.map(mismatch => ({ mismatch, topic: risk.topic.path })))
    .find(one => one.mismatch.evidence.id === id);
}

// PRETOTYPE: what the AI found that is still open, as cards list it: the answers the protocol contradicts first, each
// once though two risks draw on it, then its concerns, most serious first; and what the reviewer settled
function aiOpenOf(risks: RiskReview[]): ReviewNote[] {
  const mismatches = [ ...new Map(risks.flatMap(one => one.mismatches.map(mismatch => mismatch.evidence))
    .map(note => [ note.id, note ])).values() ];
  return [ ...mismatches, ...bySeverity(risks.flatMap(one => one.aiOpen)) ];
}
function aiSettledOf(risks: RiskReview[]): ReviewNote[] {
  return risks.flatMap(one => one.aiSettled);
}

// Everything the AI pre-review found, in a table: filling the height beside the list, or, unfolded in the list, as
// tall as its rows
function AiPreReview({ risks, unfiled, about, doing, onShow, onOpenNote, heading, trailing, fitRows = false }:
ReviewProps & {
  // What ends the heading's line
  trailing?: ReactNode;
  onShow: (note: ReviewNote) => void;
  // Where the issue made of a finding is listed in the review
  onOpenNote: (id: string) => void;
  heading?: ReactNode;
  fitRows?: boolean;
}) {
  const [ grouped, setGrouped ] = useState(false);
  const [ withSettled, setWithSettled ] = useState(false);
  const grid = (
    <AiGrid
      risks={risks} grouped={grouped} settled={withSettled} fitRows={fitRows} about={about} onShow={onShow}
      onMakeIssue={(concern, text, severity, topic, nature, citation) =>
        doing.makeIssue(concern, text, severity, topic, nature, citation)}
      prepare={concern => {
        const found = concern.kind === "contradiction" ? mismatchOf(risks, concern.id) : undefined;
        return found ? { text: mismatchIssue(found.mismatch), topic: found.topic }
          : { text: concern.suggestion ? `${concern.text}\n\n${concern.suggestion}` : concern.text,
            severity: concern.severity, topic: concern.topicPath,
            nature: concern.nature === "suggestion" ? "suggestion" : undefined, citation: concern.citation };
      }}
      onShowIssue={concern => issueShower(risks, unfiled, onOpenNote, issue => issue.from === concern.id)}
      onDismiss={concern => doing.dismiss(concern)} onUndismiss={concern => doing.undismiss(concern)}
    />
  );
  return (
    <Stack spacing={fitRows ? 1 : 2} sx={fitRows ? undefined : { height: "100%", minHeight: 360 }}>
      <Stack direction="row" sx={{ alignItems: "center", columnGap: 2, flexWrap: "wrap" }}>
        {heading}
        <FormControlLabel label="Group by risk"
          control={<Switch size={fitRows ? "small" : "medium"} checked={grouped}
            onChange={event => setGrouped(event.target.checked)} />} />
        <FormControlLabel label="Show settled"
          control={<Switch size={fitRows ? "small" : "medium"} checked={withSettled}
            onChange={event => setWithSettled(event.target.checked)} />} />
        {trailing}
      </Stack>
      {fitRows ? grid : <Box sx={{ flex: 1, minHeight: 0 }}>{grid}</Box>}
    </Stack>
  );
}

// All the reviewer's issues, in a table: filling the height beside the list, or, unfolded in the list, as tall as its
// rows
function AllIssues({ risks, unfiled, about, doing, onShow, heading, trailing, fitRows = false }: ReviewProps & {
  // What ends the heading's line
  trailing?: ReactNode;
  onShow: (note: ReviewNote) => void;
  heading?: ReactNode;
  fitRows?: boolean;
}) {
  return (
    <IssueTable
      fill={!fitRows} fitRows={fitRows} dense={fitRows}
      issues={[ ...risks.flatMap(one => one.issues), ...unfiled ]}
      risks={risks.map(one => ({ path: one.topic.path, label: one.topic.label }))}
      about={about} doing={doing} onShow={onShow} heading={heading ?? <Box sx={{ flex: 1 }} />} trailing={trailing}
    />
  );
}

// Whether the reviewer has considered a risk, ticked off as done: named "Considered" beside the risk's title, or, in a
// list, named by a tooltip
function ConsideredCheck({ risk, doing, labelled = false }: {
  risk: RiskReview;
  doing: ReviewDoing;
  labelled?: boolean;
}) {
  const [ saving, setSaving ] = useState(false);
  const check = (
    <Checkbox
      size="small" checked={risk.considered} disabled={saving}
      onChange={(_event, checked) => {
        setSaving(true);
        void doing.consider(risk.topic.path, checked).finally(() => setSaving(false));
      }}
      slotProps={{ input: { "aria-label": `${risk.topic.label} considered` } }}
    />
  );
  return labelled ? (
    <FormControlLabel control={check} label="Considered" labelPlacement="end"
      sx={{ mr: 0, "& .MuiFormControlLabel-label": { typography: "body2", color: "text.secondary" } }} />
  ) : (
    <Tooltip disableInteractive title={risk.considered ? "Considered. Click to unmark" : "Mark as considered"}
      placement="left">
      {check}
    </Tooltip>
  );
}

// A risk's name, grey once considered, and what is under it
function RiskName({ risk, counted = true }: { risk: RiskReview; counted?: boolean }) {
  return <EntryName label={risk.topic.label} done={risk.considered} counts={counted ? countsOf(risk) : []} />;
}

// An entry's name, grey once done with, and what is under it, counted as the contents count what is in a part
function EntryName({ label, done = false, counts }: {
  label: string;
  done?: boolean;
  counts: ReturnType<typeof countsOf>;
}) {
  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography variant="body2"
        sx={{ color: done ? "text.secondary" : "primary.main", fontWeight: "fontWeightMedium" }}>
        {label}
      </Typography>
      {counts.length > 0 && (
        <Tooltip disableInteractive placement="right" title={counts.map(({ kind, count, worst }) =>
          `${plural(count, COUNTED[kind][0], COUNTED[kind][1])}${worst ? `, the most important ${worst.toLowerCase()}`
            : ""}`).join(", ")}>
          <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
            {counts.map(({ kind, count, worst }) => <KindCount key={kind} kind={kind} count={count} extra={worst} />)}
          </Box>
        </Tooltip>
      )}
    </Box>
  );
}

// An entry of the panel's list unfolded, white with what is under it, as the whole review's chosen entry and its page
const openSx = (open: boolean) => (open ? { bgcolor: "background.paper" } : {});

// An entry in the panel's list, unfolding under it: the caret saying whether it is open, a slot for its icon, so
// every entry's name lines up as in the whole review's list, its name, and what can be done with it at the end, apart,
// so opening it and doing that are not mistaken for each other
function PanelEntry({ open, onClick, icon, end, children }: {
  open: boolean;
  onClick: () => void;
  icon?: ReactNode;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    // One row under the pointer, though it opens and its end acts apart. Open, it stays at the top while what is
    // under it scrolls by, so the reviewer keeps sight of where they are: white, with a line under it, and under the
    // pointer a grey shade laid over the white, so nothing shows through
    <Stack direction="row" sx={theme => {
      const shade = (theme.vars ?? theme).palette.action.hover;
      return { alignItems: "flex-start",
        ...open ? { position: "sticky", top: 0, zIndex: 3, bgcolor: "background.paper",
          boxShadow: `0 1px 0 ${(theme.vars ?? theme).palette.divider}`,
          "&:hover": { backgroundImage: `linear-gradient(${shade}, ${shade})` } }
          : { "&:hover": { bgcolor: theme.alpha(theme.palette.background.paper, 0.5) } } };
    }}>
      <ButtonBase
        onClick={onClick} aria-expanded={open}
        sx={{ flex: 1, minWidth: 0, justifyContent: "flex-start", alignItems: "flex-start", gap: 0.75,
          textAlign: "start", py: 0.75, pl: 1, pr: 0.5, minHeight: 40 }}
      >
        <Stack direction="row" sx={{ alignItems: "center", flexShrink: 0 }}>
          {open ? <ExpandMoreOutlined fontSize="small" /> : <ChevronRightOutlined fontSize="small" />}
          <Box sx={{ width: "1rem", display: "flex", ml: 0.25 }}>{icon}</Box>
        </Stack>
        {children}
      </ButtonBase>
      {end && <Box sx={{ mr: 0.75, mt: 0.25 }}>{end}</Box>}
    </Stack>
  );
}

// A risk in the panel's list: its name and what is under it, ticked off as considered at the end
function RiskHeading({ risk, doing, open, onClick }: {
  risk: RiskReview;
  doing: ReviewDoing;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <PanelEntry open={open} onClick={onClick} end={<ConsideredCheck risk={risk} doing={doing} />}>
      {/* Open, what it counts is all under it */}
      <RiskName risk={risk} counted={!open} />
    </PanelEntry>
  );
}

// Everything under a risk: in full, what the schema says to look at; the AI's read; the answers the protocol
// contradicts; what the AI raised, open then settled; the reviewer's issues; and a way to add one
function RiskDetail({ risk, dense = false, about, doing, onShow, onShowIssue }: {
  risk: RiskReview;
  dense?: boolean;
  about: (note: ReviewNote) => string;
  doing: ReviewDoing;
  onShow: (note: ReviewNote) => void;
  // PRETOTYPE: how to go to the reviewer's issue that matches, once it is there
  onShowIssue?: (find: (issue: ReviewNote) => boolean) => (() => void) | undefined;
}) {
  const found = risk.mismatches.length > 0 || risk.aiOpen.length > 0 || risk.aiSettled.length > 0;
  // From the app: what the schema says to look at for this risk
  const guidance = risk.topic.description && <Guidance text={risk.topic.description} dense={dense} />;
  // From the AI: its read, in its own frame, then what it found, the answers it read the protocol to contradict and
  // its concerns, as cards, each made into an issue or dismissed where it is, and kept there saying so
  const ai = (Boolean(risk.assessment) || found) && (
    <Stack spacing={1}>
      {risk.assessment && (
        <AiBlock dense={dense}>
          <Typography variant={dense ? "caption" : "body2"}>{risk.assessment}</Typography>
        </AiBlock>
      )}
      {found && (
        <AiCards open={aiOpenOf([ risk ])} settled={risk.aiSettled} actions={doing.actions} about={about}
          onShow={onShow} mismatched={note => mismatchOf([ risk ], note.id)?.mismatch}
          onShowIssue={note => onShowIssue?.(issue => issue.from === note.id)} />
      )}
    </Stack>
  );
  // PRETOTYPE: the REB's standard questions nobody has raised yet
  const standards = <StandardQuestions risk={risk} dense={dense} doing={doing}
    onShowIssue={path => onShowIssue?.(issue => issue.standard === path)} />;
  // PRETOTYPE: beside the page, what the AI raised under the risk and the reviewer's issues are cards, as the notes are
  if (dense) {
    return (
      <Stack spacing={1.25}>
        {guidance}
        {ai}
        {standards}
        <IssuesTitle count={risk.issues.length} />
        <IssueCards issues={bySeverity(risk.issues)} actions={doing.actions} about={about} onShow={onShow}
          defaultRisk={risk.topic.path} onAdd={(text, severity, topic, nature, citation) =>
            doing.addIssue(filed(topic), text, severity, nature, { citation })} />
      </Stack>
    );
  }
  // The reviewer's own, in the grid of all their issues, narrowed to the risk
  const yours = (
    <IssueTable
      compact dense={dense} issues={risk.issues} risks={[ { path: risk.topic.path, label: risk.topic.label } ]}
      defaultRisk={risk.topic.path} about={about} doing={doing} onShow={onShow}
      heading={<IssuesTitle count={risk.issues.length} />}
    />
  );
  // In full, one under another, in the order the reviewer goes through them: what to look at, what is commonly
  // raised, what the AI found, then what they write
  return (
    <Stack spacing={3}>
      {guidance}
      {standards}
      {ai}
      {yours}
    </Stack>
  );
}

// PRETOTYPE: what reviewers commonly raise under a risk, from the REB's issue library, that neither the AI nor the
// reviewer has raised here, folded; each is raised as an issue in the board's wording, its type and policy with it,
// which the reviewer can change first
function StandardQuestions({ risk, dense, doing, onShowIssue }: {
  risk: RiskReview;
  dense: boolean;
  doing: ReviewDoing;
  // PRETOTYPE: how to go to the issue raised from a question, by the question's path, once it is there
  onShowIssue?: (path: string) => (() => void) | undefined;
}) {
  const [ open, setOpen ] = useState(false);
  const [ raising, setRaising ] = useState<string>();
  // PRETOTYPE: what was raised on this visit stays in its place, saying so, until the risk is left
  const [ recent, setRecent ] = useState(new Set<string>());
  const raised = new Set([ ...risk.aiOpen, ...risk.aiSettled, ...risk.issues ].map(note => note.standard));
  const left = (risk.topic.standards ?? []).filter(one => !raised.has(one.path) || recent.has(one.path));
  if (left.length === 0) {
    return null;
  }
  return (
    <Box>
      {/* Named as the whole review's entry for it, folded, as it is what might be raised rather than what was */}
      <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open}
        sx={{ gap: 0.75, color: "primary.main", borderRadius: 1 }}>
        <LibraryBooksOutlined sx={{ fontSize: "1.125rem" }} />
        <Typography variant="subtitle2" component="h4" sx={{ fontWeight: "fontWeightBold" }}>
          Issue library ({left.length})
        </Typography>
        {open ? <ExpandLessOutlined fontSize="small" /> : <ExpandMoreOutlined fontSize="small" />}
      </ButtonBase>
      {open && (
        <Stack sx={{ mt: 0.5 }}>
          <Typography variant={dense ? "caption" : "body2"} sx={{ color: "text.secondary", pb: 1 }}>
            The board&apos;s standard wording for what reviewers often raise under this risk, not yet raised here.
            Raise one if it applies to this study.
          </Typography>
          {left.map(entry => (
            <Box key={entry.path} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
              {raising === entry.path ? (
                <Composer
                  kinds={[ "issue" ]} initialText={entry.text} initialNature={entry.nature}
                  initialSeverity={entry.severity} initialTopic={risk.topic.path} initialCitation={entry.citation}
                  saveLabel="Add issue" onCancel={() => setRaising(undefined)}
                  onSave={async (_kind, text, severity, topic, nature, citation) => {
                    await doing.addIssue(topic === "" ? undefined : topic, text, severity, nature,
                      { citation, standard: entry.path });
                    setRecent(current => new Set([ ...current, entry.path ]));
                    setRaising(undefined);
                  }}
                />
              ) : raised.has(entry.path) ? (
                <Box sx={{ opacity: 0.75 }}>
                  <Typography variant="body2" sx={{ color: "text.secondary", ...getCutShortStyle(2) }}>
                    {entry.text}
                  </Typography>
                  <Typography variant="caption" component="div" sx={{ mt: 0.5, fontWeight: "fontWeightMedium" }}>
                    Raised as an issue.{" "}
                    {onShowIssue?.(entry.path) && (
                      <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }}
                        onClick={onShowIssue(entry.path)}>
                        Show it
                      </Link>
                    )}
                  </Typography>
                </Box>
              ) : (
                <>
                  <LibraryKind entry={entry} />
                  <Typography variant="body2" sx={{ mt: 0.5, ...dense ? getCutShortStyle(3) : {} }}>
                    {entry.text}
                  </Typography>
                  {entry.citation && (
                    <Typography variant="caption" component="div" sx={{ color: "text.secondary", mt: 0.25 }}>
                      Policy: <PolicyCitation citation={entry.citation} />
                    </Typography>
                  )}
                  <Links>
                    <Link component="button" variant="caption" onClick={() => setRaising(entry.path)}>
                      Raise as an issue
                    </Link>
                  </Links>
                </>
              )}
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// The reviewer's issues as a table under a heading, with a way to add one in a row of its own at the table's top;
// filling the height it is given, or as tall as its rows
function IssueTable({ heading, trailing, note, issues, risks, defaultRisk, compact = false, keepRisk = false,
  fill = false, fitRows = compact, dense = false, about, doing, onShow }: {
  heading: ReactNode;
  // What ends the heading's line
  trailing?: ReactNode;
  note?: string;
  issues: ReviewNote[];
  risks: { path: string; label: string }[];
  defaultRisk?: string;
  compact?: boolean;
  keepRisk?: boolean;
  fill?: boolean;
  fitRows?: boolean;
  // In the panel beside the page: a quiet way to add one, and nothing said when there are none
  dense?: boolean;
  about: (note: ReviewNote) => string;
  doing: ReviewDoing;
  onShow: (note: ReviewNote) => void;
}) {
  const [ adding, setAdding ] = useState(false);
  const grid = (
    <IssuesGrid
      compact={compact} keepRisk={keepRisk} fitRows={fitRows} sayEmpty={!dense} issues={issues} risks={risks}
      about={about} onShow={onShow}
      onRemove={issue => doing.removeIssue(issue)} onReply={(issue, text) => doing.reply(issue, text)}
      onEditReply={(reply, text) => doing.editReply(reply, text)} onRemoveReply={reply => doing.removeReply(reply)}
      onChange={(issue, text, severity, topic, nature, citation) =>
        doing.editIssue(issue, text, severity, topic, nature, citation)}
      together={doing.actions.together && !doing.actions.readOnly}
      onLeaveOut={(issue, out) => doing.actions.write(out ? { leaveOut: issue.id } : { putBack: issue.id })}
      onReword={(issue, text) => doing.actions.write({ replyTo: issue.id, text, reword: "true" })}
      adding={adding} defaultRisk={defaultRisk} defaultNature={doing.defaultNature}
      onAddingDone={() => setAdding(false)}
      onAdd={(text, severity, topic, nature, citation) =>
        doing.addIssue(filed(topic), text, severity, nature, { citation })}
    />
  );
  return (
    <Stack spacing={fill ? 2 : 1} sx={fill ? { height: "100%", minHeight: 360 } : undefined}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        {heading}
        <Button size="small" variant={dense ? "text" : "contained"} startIcon={<AddOutlined />} disabled={adding}
          onClick={() => setAdding(true)}>
          Add an issue
        </Button>
        {trailing}
      </Stack>
      {note && <Typography variant="body2" sx={{ color: "text.secondary" }}>{note}</Typography>}
      {fill ? <Box sx={{ flex: 1, minHeight: 0 }}>{grid}</Box> : grid}
    </Stack>
  );
}

// What the AI pre-review says, in its frame: its colour down the side, its mark and its name, so nothing it says
// reads as the app's or the reviewer's
export function AiBlock({ dense = false, title = "AI pre-review", children }: {
  dense?: boolean;
  title?: string;
  children: ReactNode;
}) {
  return (
    <Stack spacing={dense ? 1 : 1.5} sx={theme => ({ borderInlineStart: "3px solid", borderColor: "assistant.main",
      bgcolor: theme.alpha(theme.palette.assistant.light, 0.12), borderRadius: 1, px: dense ? 1 : 2,
      py: dense ? 0.75 : 1.5 })}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
        <AutoAwesomeOutlined sx={{ fontSize: "1.125rem", color: "assistant.main" }} />
        <Typography variant="subtitle2" component="h4" sx={{ fontWeight: "fontWeightBold", color: "assistant.main" }}>
          {title}
        </Typography>
      </Stack>
      {children}
    </Stack>
  );
}

// What the app says to look at for a risk, from its schema: reference, on a quiet surface, its first paragraph
// shown and the rest a click away; in the panel, a single line that opens it
function Guidance({ text, dense }: { text: string; dense: boolean }) {
  const [ open, setOpen ] = useState(false);
  const [ first, ...rest ] = text.split(/\n\s*\n/);
  // In the panel, its first three lines, fading out where there is more
  const [ shown, setShown ] = useState<HTMLElement | null>(null);
  const edges = useScrollEdges(shown);
  const clamped = dense && !open;
  const more = rest.length > 0 || (clamped && edges.below);
  const toggle = more || open ? () => setOpen(!open) : undefined;
  const variant = dense ? "caption" : "body2";
  return (
    // A click anywhere on it opens it or closes it, unless it selects some of its text
    <Box
      onClick={toggle && (() => {
        if (!window.getSelection()?.toString()) {
          toggle();
        }
      })}
      sx={{ bgcolor: "background.muted", borderRadius: 1, px: dense ? 1 : 2, py: dense ? 0.75 : 1.5,
        cursor: toggle ? "pointer" : undefined }}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, mb: 0.5 }}>
        <MenuBookOutlined sx={{ fontSize: "1rem", color: "text.secondary" }} />
        <Typography variant="caption" component="h4" sx={{ fontWeight: "fontWeightBold", color: "text.secondary" }}>
          What to look at
        </Typography>
      </Stack>
      <Typography ref={setShown} variant={variant} component="div"
        sx={theme => ({ whiteSpace: "pre-wrap", color: "text.secondary",
          ...clamped && { overflow: "hidden", maskImage: fadeEdges(edges),
            maxHeight: `calc(3em * ${String(theme.typography[variant].lineHeight)})` } })}>
        {open ? text : first}
      </Typography>
      {toggle && (
        <Link component="button" variant="caption" sx={{ mt: 0.5 }} onClick={event => {
          event.stopPropagation();
          toggle();
        }}>
          {open ? "Less" : "More"}
        </Link>
      )}
    </Box>
  );
}

function Links({ children }: { children: ReactNode }) {
  return <Stack direction="row" sx={{ gap: 1.5, flexWrap: "wrap", mt: 0.25 }}>{children}</Stack>;
}

// The reviewer's issues under an entry, titled as the AI's block over them is: its mark and its name, in the issues'
// colour
function IssuesTitle({ count }: { count: number }) {
  const name = useContext(IssuesName);
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, flex: 1, color: "issue.main" }}>
      <RateReviewOutlined sx={{ fontSize: "1.125rem" }} />
      <Typography variant="subtitle2" component="h4" sx={{ fontWeight: "fontWeightBold" }}>
        {name} ({count})
      </Typography>
    </Stack>
  );
}

// The entry for the reviewer's issues filed under none of their risks, counted as a risk's are
function OtherName({ count, counted = true }: { count: number; counted?: boolean }) {
  return <EntryName label="Other" counts={counted && count > 0 ? [ { kind: "issue", count } ] : []} />;
}

// The reviewer's issues filed under none of their risks: the grid of all their issues, narrowed to these, its risk
// kept to file them
function OtherIssues({ risks, unfiled, about, doing, onShow, fitRows }: ReviewProps & {
  onShow: (note: ReviewNote) => void;
  fitRows?: boolean;
}) {
  return (
    <IssueTable
      compact keepRisk fitRows={fitRows} dense={fitRows} issues={unfiled}
      risks={risks.map(one => ({ path: one.topic.path, label: one.topic.label }))}
      about={about} doing={doing} onShow={onShow} heading={<IssuesTitle count={unfiled.length} />}
    />
  );
}

function Others({ others, doing }: { others: OthersRaised[]; doing: ReviewDoing }) {
  return others.map(one => (
    <Typography key={one.group} variant="caption"
      sx={{ display: "block", px: 1.5, py: 1, borderTop: 1, borderColor: "divider", color: "text.secondary" }}>
      {one.group} raised {plural(one.count, "issue")}
      {one.shared > 0 ? `, ${one.shared} on what you also review` : ""}.{" "}
      <Link component="button" variant="caption" onClick={() => doing.showOthers(one.group)}>Show them</Link>
    </Typography>
  ));
}

// What the reviewer decided, when it no longer waits on them, with the letter they sent
function Decided({ decision, wide }: { decision: DecisionActions; wide: boolean }) {
  return (
    <Typography variant="caption" sx={{ color: "text.secondary", flex: wide ? 1 : undefined }}>
      {decision.decided ?? "Not waiting on your decision now."}
      {decision.readLetter && (
        <>
          {" "}
          <Link component="button" variant="caption" onClick={decision.readLetter}>Read your letter</Link>
        </>
      )}
      {/* PRETOTYPE: a letter waiting on the Chair is read in its own mode */}
      {!decision.readLetter && decision.letter && (
        <>
          {" "}
          <Link component="button" variant="caption" onClick={decision.letter.onOpen}>Open the letter</Link>
        </>
      )}
    </Typography>
  );
}

// The decision, with what was asked of the study team when it is back from them
function Decision({ decision, wide = false }: {
  decision: ReviewDoing["decision"];
  wide?: boolean;
}) {
  if (!decision) {
    return null;
  }
  if (!decision.waiting) {
    return (
      <Box data-tour="decision" sx={{ p: 1.5, borderTop: 1, borderColor: "divider" }}>
        <Decided decision={decision} wide={wide} />
      </Box>
    );
  }
  // PRETOTYPE: none of the decisions while one cannot be taken from here, saying why
  const held = (button: ReactNode) => decision.blocked
    ? <Tooltip disableInteractive title={decision.blocked}><span>{button}</span></Tooltip> : button;
  const board = decision.board && held(
    <Button variant="text" size="small" fullWidth={!wide} startIcon={<GroupsOutlined />}
      disabled={Boolean(decision.blocked)} onClick={decision.board}>
      Send to the board
    </Button>,
  );
  return (
    <Stack data-tour="decision" direction={wide ? { xs: "column", sm: "row" } : "column"} spacing={1}
      sx={{ p: 1.5, borderTop: 1, borderColor: "divider", alignItems: wide ? { sm: "center" } : undefined }}>
      {decision.decided ? <Decided decision={decision} wide={wide} /> : wide && <Box sx={{ flex: 1 }} />}
      {wide && board}
      {decision.ask && (
        <Tooltip disableInteractive title={decision.blocked ?? decision.askBlocked ?? ""}>
          <span>
            <Button variant="outlined" size="small" fullWidth={!wide} startIcon={<SendOutlined />}
              disabled={Boolean(decision.blocked ?? decision.askBlocked)} onClick={decision.ask}>
              Send pre-screen
            </Button>
          </span>
        </Tooltip>
      )}
      {decision.letter && (
        <Tooltip disableInteractive title={decision.letter.issues === 0 ? "No issues yet"
          : decision.letter.issues === 1 ? "1 issue" : `${decision.letter.issues} issues`}>
          <Button variant="outlined" size="small" fullWidth={!wide} startIcon={<ForwardToInboxOutlined />}
            onClick={decision.letter.onOpen}>
            {decision.letter.label}
          </Button>
        </Tooltip>
      )}
      {decision.send && (
        <Tooltip disableInteractive title={decision.blocked ?? decision.sendBlocked ?? ""}>
          <span>
            <Button variant="outlined" size="small" fullWidth={!wide} startIcon={<ForwardToInboxOutlined />}
              disabled={Boolean(decision.blocked ?? decision.sendBlocked)} onClick={decision.send}>
              {decision.sendLabel}
            </Button>
          </span>
        </Tooltip>
      )}
      {decision.approve && (
        <Tooltip disableInteractive title={decision.blocked ?? decision.approveBlocked ?? ""}>
          <span>
            <Button variant="contained" size="small" fullWidth={!wide} startIcon={<TaskAltOutlined />}
              disabled={Boolean(decision.blocked ?? decision.approveBlocked)} onClick={decision.approve}>
              {decision.approveLabel}
            </Button>
          </span>
        </Tooltip>
      )}
      {!wide && board}
    </Stack>
  );
}
