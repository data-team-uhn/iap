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

import { useContext, useEffect, useState, type ReactNode } from "react";

import DifferenceOutlined from "@mui/icons-material/DifferenceOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import {
  Box, Button, Checkbox, Chip, FormControlLabel, IconButton, Link, Stack, Tooltip, Typography, useTheme,
} from "@mui/material";

import { chipStyle } from "@iap/frontend-commons/chipStyle";
import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";
import TagChip from "@iap/tags/TagChip";

import { CommentAudiences, visibilityLabel, type Visibility } from "./commentVisibility";
import Composer, { kindChip } from "./Composer";
import NoteKindIcon from "./noteIcons";
import { GroupChip, GroupLabels, PersonName } from "./people";
import PolicyLine from "./PolicyLine";
import RemoveButton from "./RemoveButton";
import { IMPORTANCE_NAMES, isAnswered, isPrivate, kindInfo, markOf, NATURE_NAMES, severityShown, shortDate, wordingOf, type Nature, type ReviewNote } from "./reviewData";
import { TEAM_STATUS_COLOURS, TEAM_STATUS_NAMES } from "../progressModel";
import { ResponseBlock } from "../TeamLetter";
import TeamAnswer from "./TeamAnswer";
import Timeline, { bubbleTint } from "./Timeline";
import VisibilityIcon from "./VisibilityIcon";

import type { Message } from "./reviewModel";

function when(created: string): string {
  const date = new Date(created);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// When a note was written, to the minute, as a list of notes heads it
function whenExactly(created: string): string {
  const date = new Date(created);
  return Number.isNaN(date.getTime()) ? ""
    : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// What a note done with is, as its heading says
const DONE = { dismissed: "Dismissed", resolved: "Resolved", addressed: "Addressed" } as const;

const BY_THE_AI = new Set<ReviewNote["kind"]>([ "aiIssue", "evidence", "contradiction" ]);

// A note's heading where a list heads each note, as beside a document: what kind it is, when it was written and by
// whom, where these say something; the AI's notes are its own and undated, and the reader's private comments theirs.
// PRETOTYPE: a comment says who reads it, by an icon and in words
// PRETOTYPE: who reads a comment, as a small chip: plain when others read it, in the private comment's grey when only
// its writer does
function Readers({ note, visibility }: { note: ReviewNote; visibility: Visibility }) {
  const audience = useContext(CommentAudiences);
  const label = visibilityLabel(visibility, audience, note.group, note.mine);
  return (
    <Chip
      size="small" variant="outlined" label={label}
      icon={<VisibilityIcon level={visibility.level} />} aria-label={`Visible to: ${label}`}
      sx={theme => ({ height: 18, verticalAlign: "middle", typography: "caption", lineHeight: 1, maxWidth: "100%",
        "& .MuiChip-label": { px: 0.75 }, "& .MuiChip-icon": { fontSize: "0.8rem", ml: 0.5, mr: -0.25, color: "inherit" },
        ...visibility.level === "private" ? kindChip(theme, "privateComment")
          : { borderColor: "divider", color: "text.secondary" } })}
    />
  );
}

const headingIcon = (mark: string) => ({ fontSize: "0.9rem", color: `${mark}.main`, verticalAlign: "-0.15em", mr: 0.5 });

// The heading of a note being written, before it is any kind: a pencil, and what it is
export function DraftHeading() {
  return (
    <Typography variant="caption" component="div">
      <NoteKindIcon kind="draft" sx={headingIcon("draft")} />
      <Box component="span" sx={{ color: "draft.main", fontWeight: "fontWeightBold" }}>New note</Box>
    </Typography>
  );
}

// PRETOTYPE. The heading of a change since the version compared with, listed among the notes
export function ChangeHeading() {
  return (
    <Typography variant="caption" component="div">
      <DifferenceOutlined sx={{ ...headingIcon("text"), color: "text.secondary" }} />
      <Box component="span" sx={{ color: "text.secondary", fontWeight: "fontWeightBold" }}>Change</Box>
    </Typography>
  );
}

export function NoteHeading({ note }: { note: ReviewNote }) {
  const info = { ...kindInfo(note.kind), mark: markOf(note) };
  const byTheAi = BY_THE_AI.has(note.kind);
  const written = byTheAi ? "" : whenExactly(note.created);
  const issue = note.kind === "issue" || note.kind === "otherIssue";
  const severity = severityShown(note);
  const seriousness = severity && (IMPORTANCE_NAMES[severity] ?? severity);
  const kind = note.nature && NATURE_NAMES[note.nature];
  // Wrapped as words are, between the date and the name, each kept whole, and each dot with what comes before it,
  // so no line starts with one
  const dot = "\u00a0· ";
  return (
    <Typography variant="caption" component="div">
      <NoteKindIcon kind={note.kind} sx={headingIcon(info.mark)} />
      <Box component="span" sx={{ color: `${info.mark}.main`, fontWeight: "fontWeightBold" }}>
        {note.suggested ? "AI suggestion" : info.single}
      </Box>
      {/* PRETOTYPE: an issue says what kind it is, how important if a required change, who raised it and when, in
          that order */}
      {issue && kind && (
        <>{dot}<Box component="span" sx={{ whiteSpace: "nowrap", color: `${info.mark}.main` }}>{kind}</Box></>
      )}
      {issue && seriousness && (
        <>{dot}<Box component="span" sx={{ whiteSpace: "nowrap", color: `${info.mark}.main` }}>{seriousness}</Box></>
      )}
      {issue && <>{dot}<Box component="span" sx={{ whiteSpace: "nowrap" }}><PersonName user={note.author} /></Box></>}
      {written && <>{dot}<Box component="span" sx={{ whiteSpace: "nowrap" }}>{written}</Box></>}
      {note.done && <>{dot}<Box component="span" sx={{ fontWeight: "fontWeightBold" }}>{DONE[note.done]}</Box></>}
      {/* PRETOTYPE: one of the group's issues not in the review the study team gets */}
      {/* PRETOTYPE: one the study team answered, waiting on its reviewers to resolve it or follow it up, in the
          colour of their response, or what it waits on in that status's */}
      {isAnswered(note) && <>{dot}<AnsweredChip status={note.teamStatus} /></>}
      {note.leftOutBy && !note.done && (
        <>{dot}<Box component="span" sx={{ fontWeight: "fontWeightBold", whiteSpace: "nowrap" }}>Not in review</Box></>
      )}
      {/* PRETOTYPE: from before the submission was last sent back, about an answer that changed since */}
      {note.answerChanged && (
        <>{dot}<Box component="span" sx={{ fontWeight: "fontWeightBold", whiteSpace: "nowrap" }}>Answer changed</Box></>
      )}
      {!byTheAi && !issue && !(isPrivate(note) && note.mine) && (
        <>{dot}<Box component="span" sx={{ whiteSpace: "nowrap" }}><PersonName user={note.author} /></Box></>
      )}
      {note.kind === "comment" && note.visibility && <>{dot}<Readers note={note} visibility={note.visibility} /></>}
    </Typography>
  );
}

// One of a note's fields, named before its value, "Severity: Medium", the name quieter and smaller than the value. A
// value in words runs on after the name and wraps under it, as a paragraph would, the column being narrow
function Field({ label, chip = false, children }: { label: string; chip?: boolean; children: ReactNode }) {
  const name = <Box component="span" sx={{ typography: "caption", color: "text.secondary", mr: 0.75 }}>{label}:</Box>;
  if (chip) {
    return <Box sx={{ display: "inline-flex", alignItems: "center" }}>{name}{children}</Box>;
  }
  return <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{name}{children}</Typography>;
}

// Words on a note leading elsewhere, where there is somewhere to go: a question to it in the form, an issue to the
// note it was made of, and back
function TextLink({ text, onShow, variant = "body2" }: { text: string; onShow?: () => void;
  variant?: "body2" | "inherit" }) {
  return onShow ? (
    // Underlined, as the review's tables link what an issue is about, and wrapping after its name as words do, which a
    // button cannot: a link acting as one
    <Link component="span" role="button" tabIndex={0} variant={variant} onClick={onShow}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onShow();
        }
      }}
      sx={{ cursor: "pointer" }}>
      {text}
    </Link>
  ) : text;
}

// Whose group raised an issue and how serious it is, each named, on one line as far as it goes
function Chips({ note }: { note: ReviewNote }) {
  const labels = useContext(GroupLabels);
  // PRETOTYPE: the reviewer's group's issues are all theirs; how serious one is, or what kind, its heading says
  const group = note.group && note.kind !== "issue" ? labels.get(note.group) : undefined;
  const headed = note.kind === "issue" || note.kind === "otherIssue";
  if (!group && (headed || !note.severity)) {
    return null;
  }
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 2, rowGap: 0.5 }}>
      {group && (
        <Field label={note.kind === "teamQuestion" ? "Asked of" : "Raised by"} chip>
          <GroupChip label={group} mine={note.kind === "issue"} />
        </Field>
      )}
      {/* What it is, then, for a required change, how serious */}
      {!headed && note.nature && (
        <Field label="Type" chip><TagChip tags={[ note.nature ]} category="issue-kind" /></Field>
      )}
      {!headed && severityShown(note) && (
        <Field label="Importance" chip><TagChip tags={[ severityShown(note) ?? "" ]} category="severity" /></Field>
      )}
    </Box>
  );
}

// PRETOTYPE. Where changing or removing an issue would be, once it went to the study team: it stays as they read it
export function SentLock({ sent }: { sent: string }) {
  const on = new Date(sent).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <Tooltip disableInteractive title={`Sent to the study team on ${on}, so it stays as they read it. Reply to it instead.`}>
      <LockOutlined fontSize="small" aria-label={`Sent to the study team on ${on}`}
        sx={{ color: "text.disabled", mx: 0.75, my: 0.5 }} />
    </Tooltip>
  );
}

// The buttons changing or removing one of the reader's own notes, at the end of the line heading it; an issue sent
// to the study team says it stays as sent instead
export function NoteActions({ note, onEdit, onRemove }: {
  note: ReviewNote;
  onEdit?: () => void;
  onRemove?: () => Promise<void>;
}) {
  if (!note.mine || (!onEdit && !onRemove)) {
    return null;
  }
  if (note.sent) {
    return <Box sx={{ ml: "auto", display: "flex" }}><SentLock sent={note.sent} /></Box>;
  }
  return (
    <Box sx={{ ml: "auto", display: "flex", mr: -0.75 }}>
      {onEdit && (
        <Tooltip title="Change">
          <IconButton size="small" aria-label="Change" onClick={onEdit}>
            <EditOutlined fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      {onRemove && <RemoveButton what={WHAT[note.kind] ?? "note"} text={note.text} onRemove={onRemove} />}
    </Box>
  );
}

// What an issue was made of, as it says
const FROM: Partial<Record<ReviewNote["kind"], string>> = { contradiction: "an AI-found mismatch",
  aiIssue: "the AI pre-review", comment: "a reviewer's comment" };

// What each kind of note the reviewer writes is called, where they are asked before removing one
const WHAT: Partial<Record<ReviewNote["kind"], string>> = { issue: "issue", comment: "comment" };

// PRETOTYPE. One note as a card: what kind it is, who wrote it and when, and what it says; for an extracted
// answer, what the AI read and how sure it is. Discussion and issues can be answered; the reviewer's own can be
// changed or removed. An AI pre-review note can be made into an issue, worded and rated as the reviewer sees fit,
// or dismissed; whoever shows the card says whether it is being made into an issue, to colour it as one meanwhile.
export default function NoteCard({ note, answerLabel, onReply, onEdit, onRemove, onMakeIssue, onDismiss, adopting,
  onAdopting, onEditReply, onRemoveReply, headed = false, editing, onEditing, question, formAnswer, onShowAnswer,
  askedAs, write, onShowNote, together = false, replyOpen = false }: {
  note: ReviewNote;
  // PRETOTYPE: shown unfolded, as a conversation, its reply field open under it, waiting to be written in
  replyOpen?: boolean;
  // For a source or a contradiction shown away from its question, as beside a document, the question it is about
  question?: string;
  // For a contradiction, what the form answers, as its options call it
  formAnswer?: string;
  // For a linked answer or a contradiction shown beside a document, going to the question in the form, which its
  // question links to
  onShowAnswer?: () => void;
  // For a contradiction, the question and the form asking it, as an issue made of it names them
  askedAs?: { question: string; form?: string };
  // PRETOTYPE: writing what is done with it, resolving, reopening or taking back a dismissal
  write?: (fields: Record<string, string>) => Promise<void>;
  // Going to another note, by path: the one an issue was made of, or an issue made of this one
  onShowNote?: (id: string) => void;
  // PRETOTYPE: whether the group's issues go into its letter, which one can be left out of, and a colleague's
  // reworded for
  together?: boolean;
  // Whether the list showing it heads it already with what it is, when and by whom, and with the buttons
  // changing or removing it, which then say when it is being changed
  headed?: boolean;
  editing?: boolean;
  onEditing?: (editing: boolean) => void;
  // The extracted answer as the question's options call it
  answerLabel?: string;
  onReply?: (text: string) => Promise<void>;
  onEdit?: (text: string, severity?: string, topic?: string, nature?: Nature, citation?: string,
    visibility?: Visibility) => Promise<void>;
  onRemove?: () => Promise<void>;
  onMakeIssue?: (text: string, severity?: string, topic?: string, nature?: Nature, citation?: string) => Promise<void>;
  onDismiss?: () => Promise<void>;
  // Changing or removing one of the reader's own replies, by its path
  onEditReply?: (reply: string, text: string) => Promise<void>;
  onRemoveReply?: (reply: string) => Promise<void>;
  adopting?: boolean;
  onAdopting?: (adopting: boolean) => void;
}) {
  const info = { ...kindInfo(note.kind), mark: markOf(note) };
  const [ replying, setReplying ] = useState(replyOpen);
  // PRETOTYPE: opened by its button, the reply field takes the focus; open already, it leaves it where it is
  const [ askedToReply, setAskedToReply ] = useState(false);
  // PRETOTYPE: what was sent from it, counted to empty it; open already, it stays open for what comes next
  const [ sent, setSent ] = useState(0);
  const [ ownEditing, setOwnEditing ] = useState(false);
  const isEditing = editing ?? ownEditing;
  const setEditing = onEditing ?? setOwnEditing;
  const [ ownAdopting, setOwnAdopting ] = useState(false);
  const isAdopting = adopting ?? ownAdopting;
  const setAdopting = onAdopting ?? setOwnAdopting;
  // The AI's comments, the reader's private comments and shared ones can become issues; a shared comment the reader
  // already raised is not offered again
  const shared = note.kind === "comment" && !isPrivate(note);
  const canAdopt = onMakeIssue && !note.done && (note.kind === "aiIssue" || (isPrivate(note) && note.mine)
    || ((shared || note.kind === "contradiction") && !note.raisedByMe));
  // A shared comment is anyone's to resolve who reads it, an issue or a private comment its author's; the AI's
  // comments and the contradictions are dismissed instead, for the reader alone
  // PRETOTYPE: any of the group's issues, as its letter is the group's; a comment only its writer's
  // An answered point is resolved with its response, as followed up
  const canResolve = write && !note.done && (shared
    || (note.kind === "issue" && (note.mine || together)) || (note.kind === "comment" && note.mine));
  // PRETOTYPE: a point sent to the study team is a conversation with them, which the group can follow up
  const canFollowUp = Boolean(note.timeline) && Boolean(write) && !note.done
    && (note.mine || together || note.kind === "teamQuestion");
  const canDismiss = onDismiss && !note.done && (note.kind === "aiIssue" || note.kind === "contradiction");
  const canReopen = write && note.done === "resolved" && (shared || note.mine);
  const canAnswer = onReply && (shared || note.kind === "issue" || note.kind === "otherIssue"
    || note.kind === "teamQuestion");
  // PRETOTYPE: of the group's issues going into its letter, a colleague's is reworded by a reply the letter then uses,
  // never changed; any can be left out of the letter, or put back
  const inLetter = Boolean(write) && together && note.kind === "issue" && !note.sent && !note.done && !note.asked;
  const canReword = inLetter && !note.mine;
  const [ rewording, setRewording ] = useState(false);
  const wording = wordingOf(note);
  const afterSending = () => {
    setReplying(replyOpen);
    setRewording(false);
    setSent(count => count + 1);
  };
  // PRETOTYPE: a conversation shown open is read
  const unreadThread = note.unread ? note.threadPath : undefined;
  useEffect(() => {
    if (unreadThread && write) {
      void write({ read: unreadThread });
    }
  }, [ unreadThread, write ]);

  if (isEditing && onEdit) {
    return (
      <Stack spacing={1}>
        <RewordingInUse issue={note} />
        <Composer
          kinds={[ note.kind ]} initialText={note.text} initialSeverity={note.severity} initialNature={note.nature}
          initialTopic={note.topicPath ?? ""} initialCitation={note.citation} saveLabel="Save"
          // PRETOTYPE: a comment others replied to can only be read more widely, as they wrote for its readers
          initialVisibility={note.visibility} widenOnly={note.replies.some(reply => !reply.mine)}
          onCancel={() => setEditing(false)}
          onSave={async (_kind, text, severity, topic, nature, citation, visibility) => {
            await onEdit(text, severity, topic, nature, citation, visibility);
            setEditing(false);
          }}
        />
      </Stack>
    );
  }
  if (isAdopting && onMakeIssue) {
    // A contradiction is put to the study team as the question, in its form, what each says, and where the protocol
    // says it
    const page = note.passage?.page;
    const asked = askedAs ? `${askedAs.form ? `In "${askedAs.form}", ` : ""}"${askedAs.question}" is answered`
      : "The form says";
    const initialText = note.kind === "contradiction"
      ? `${asked} ${formAnswer ?? ""}, but the protocol says ${answerLabel ?? note.extracted ?? ""}`
        + `${page ? ` (page ${page})` : ""}. Please make them agree, or explain why they differ.`
      : note.suggestion ? `${note.text}\n\n${note.suggestion}` : note.text;
    return (
      <Composer
        kinds={[ "issue" ]} initialText={initialText} about={note.question ? [ note.question ] : []}
        initialSeverity={note.severity} initialTopic={note.topicPath} saveLabel="Add issue"
        initialNature={note.nature === "suggestion" ? "suggestion" : undefined} initialCitation={note.citation}
        onCancel={() => setAdopting(false)}
        onSave={async (_kind, text, severity, topic, nature, citation) => {
          await onMakeIssue(text, severity, topic, nature, citation);
          setAdopting(false);
        }}
      />
    );
  }
  return (
    <Box sx={note.done ? { opacity: 0.65 } : undefined}>
      {/* What it is, with the tools on the same line; under it the risk it is filed under, then who wrote it, for
          which group, and when */}
      {/* Headed, the heading says what it is, and holds the tools */}
      {!headed && (
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, minHeight: 28 }}>
          {/* What the AI says carries its mark */}
          <NoteKindIcon kind={note.kind} sx={{ fontSize: "0.9rem", color: `${info.mark}.main`, mr: -0.25 }} />
          <Typography variant="caption" sx={{ color: `${info.mark}.main`, fontWeight: "fontWeightBold" }}>
            {info.single}
          </Typography>
          <NoteActions note={note} onEdit={onEdit && (() => setEditing(true))} onRemove={onRemove} />
        </Stack>
      )}
      {/* Each field named, so the chips and the risk are not left to be guessed */}
      <Stack sx={{ gap: 0.5, mb: 0.5 }}>
        <Chips note={note} />
        {note.topic && <Field label="Topic">{note.topic}</Field>}
      </Stack>
      {!headed && (
        <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mb: 0.5 }}>
          {!BY_THE_AI.has(note.kind) && <><PersonName user={note.author} /> · </>}{when(note.created)}
        </Typography>
      )}
      {/* What the AI found says only what is not in view: beside a document, whose passage shows, the question,
          leading to it in the form, and its answer; beside the form, which shows those, neither. Then what the
          protocol suggests, where it differs from the answer or the AI found a mismatch, and why the AI read it so */}
      {(note.kind === "evidence" || note.kind === "contradiction") && (
        <Stack sx={{ gap: 0.5 }}>
          {question && <Field label="Question"><TextLink text={question} onShow={onShowAnswer} /></Field>}
          {question && formAnswer && <Field label="Answer">{formAnswer}</Field>}
          {/* PRETOTYPE: what the AI suggests for an answer not given yet shows in its input beside the form */}
          {(note.kind === "contradiction" || (answerLabel ?? note.extracted) !== formAnswer)
            && !(note.suggested && !question) && (
            <Field label="Protocol suggests"><b>{answerLabel ?? note.extracted}</b></Field>
          )}
          {note.reasoning && <Field label="Reasoning">{note.reasoning}</Field>}
        </Stack>
      )}
      {note.kind !== "evidence" && note.kind !== "contradiction" && (
        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{note.text}</Typography>
      )}
      {/* PRETOTYPE: a point sent to the study team, its conversation with them and among the reviewers, as one
          timeline under it */}
      {note.timeline && (
        <Timeline entries={note.timeline} current={note.text} onEdit={onEditReply} onRemove={onRemoveReply} />
      )}
      {/* PRETOTYPE: who read the conversation: the study team, when, for one with them; how many reviewers else */}
      {(note.seenByTeam ?? (note.kind === "comment" && note.threadPath && note.seenBy)) && (
        <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.5, textAlign: "end" }}>
          {note.seenByTeam ? `Seen by the study team · ${shortDate(note.seenByTeam)}`
            : `Seen by ${String(note.seenBy)} ${note.seenBy === 1 ? "reviewer" : "reviewers"}`}
        </Typography>
      )}
      {note.suggestion && (
        <Box sx={{ mt: 0.5 }}>
          <Field label="Suggestion">{note.suggestion}</Field>
        </Box>
      )}
      <PolicyLine note={note} />
      <TeamAnswer note={note} />
      {!note.timeline && (
        <Thread replies={note.replies} onEdit={onEditReply} onRemove={onRemoveReply} usedWording={wording.reword}
          onAdopt={note.mine && onEdit && !note.sent ? text => onEdit(text) : undefined} />
      )}
      {note.leftOutBy && (
        <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.5 }}>
          Taken out of the review by <PersonName user={note.leftOutBy} />
        </Typography>
      )}
      {/* An issue and the note it was made of each lead to the other */}
      {note.raisedAs?.map(issue => (
        <Typography key={issue.id} variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.5 }}>
          Raised as <TextLink text="an issue" variant="inherit" onShow={onShowNote && (() => onShowNote(issue.id))} />
          {" by "}<PersonName user={issue.author} />
        </Typography>
      ))}
      {note.issuesOnAnswer?.map(issue => (
        <Typography key={issue.id} variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.5 }}>
          <PersonName user={issue.author} />{" already raised "}
          <TextLink text="an issue" variant="inherit" onShow={onShowNote && (() => onShowNote(issue.id))} />
          {" on this answer"}
        </Typography>
      ))}
      {note.from && note.fromKind && FROM[note.fromKind] && (
        <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.5 }}>
          {"Raised from "}
          <TextLink text={FROM[note.fromKind] ?? ""} variant="inherit"
            onShow={onShowNote && (() => onShowNote(note.from ?? ""))} />
        </Typography>
      )}
      {/* Done with, it says how, and what takes it back */}
      {note.done && (
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mt: 0.5 }}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {note.done === "dismissed" ? "Dismissed by you"
              : note.done === "resolved" ? <>Resolved by <PersonName user={note.resolvedBy ?? ""} /></>
                : (note.raisedAs?.length ?? 0) > 0 ? "" : "Addressed by an issue"}
          </Typography>
          {write && note.done === "dismissed" && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => void write({ undismiss: note.id })}>Undo</Button>
          )}
          {canReopen && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => void write({ unresolve: note.id })}>Reopen</Button>
          )}
        </Stack>
      )}
      {(Boolean(canAnswer && !replying) || Boolean(canAdopt) || Boolean(canResolve && !(canAnswer && replying))
        || Boolean(canDismiss)
        || inLetter) && (
        <Stack direction="row" sx={{ ml: -0.75, mt: 0.25, flexWrap: "wrap" }}>
          {canAnswer && !replying && !rewording && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => {
                setAskedToReply(true);
                setReplying(true);
              }}>Reply</Button>
          )}
          {canAdopt && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => setAdopting(true)}>Raise as an issue</Button>
          )}
          {canDismiss && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => void onDismiss()}>Dismiss</Button>
          )}
          {canResolve && !(canAnswer && replying) && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => void write({ resolve: note.id })}>Resolve</Button>
          )}
          {canReword && !rewording && !replying && (
            <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75 }}
              onClick={() => setRewording(true)}>Reword for the study team</Button>
          )}
          {inLetter && write && (
            <IncludeCheck indent included={!note.leftOutBy}
              onChange={included => write(included ? { putBack: note.id } : { leaveOut: note.id })} />
          )}
        </Stack>
      )}
      {/* PRETOTYPE: a reply, or, to a colleague's issue going into the letter, a rewording of it, one composer */}
      {canAnswer && (replying || rewording) && (
        <Box sx={{ mt: 1 }}>
          <Composer
            key={sent} kinds={[]} saveLabel="Reply" focusOnOpen={askedToReply || rewording}
            cancellable={!replyOpen || rewording}
            actions={canResolve && replying && !rewording && (
              <Button size="small" variant="outlined" onClick={() => void write({ resolve: note.id })}>Resolve</Button>
            )}
            onCancel={() => {
              setReplying(false);
              setRewording(false);
            }}
            // A question the team started has no reviewers' side to keep a reply for reviewers only
            followUp={canFollowUp && write ? { first: true, only: note.kind === "teamQuestion", onSave: async text => {
              await write({ replyTo: note.id, text, followUp: "true" });
              afterSending();
            } } : undefined}
            reword={canReword && write ? { wording: wording.text, first: rewording, onSave: async text => {
              await write({ replyTo: note.id, text, reword: "true" });
              afterSending();
            } } : undefined}
            onSave={async (_kind, text) => {
              await onReply(text);
              afterSending();
            }}
          />
        </Box>
      )}
    </Box>
  );
}

// A note in brief, as a list shows one not selected: what kind it is and how serious, whose group raised an issue,
// how many replies it has, then its own words
export function NoteSummary({ note, headed = false }: { note: ReviewNote; headed?: boolean }) {
  const info = { ...kindInfo(note.kind), mark: markOf(note) };
  return (
    <Box sx={{ px: 1.5, pb: 1, ...note.done ? { opacity: 0.65 } : {} }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, minHeight: headed ? undefined : 24 }}>
        {!headed && <NoteKindIcon kind={note.kind} sx={{ fontSize: "0.9rem", color: `${info.mark}.main`, mr: -0.25 }} />}
        {!headed && (
          <Typography variant="caption" sx={{ color: `${info.mark}.main`, fontWeight: "fontWeightBold" }}>
            {info.single}
          </Typography>
        )}
        <Chips note={note} />
        {note.replies.length > 0 && (
          <Typography variant="caption" sx={{ color: "text.secondary", ml: "auto" }}>
            {note.replies.length === 1 ? "1 reply" : `${note.replies.length} replies`}
          </Typography>
        )}
      </Stack>
      {/* PRETOTYPE: answered, the point in two lines, the team's response under it, which is the news */}
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", ...isAnswered(note) ? getCutShortStyle(2) : {} }}>
        {note.text}
      </Typography>
      {isAnswered(note) && (
        <Box sx={{ mt: 0.75 }}><ResponseBlock answer={note.teamAnswer} status={note.teamStatus} lines={2} /></Box>
      )}
    </Box>
  );
}

// The replies to a note, under it: who wrote each and when, and what it says; the reader's own can be changed or
// removed in place
// PRETOTYPE: a point the study team answered, in the colour of their response, or what it waits on in that status's
function AnsweredChip({ status }: { status?: string }) {
  const theme = useTheme();
  const waiting = status === "sponsor-pending" || status === "needs-pi" ? status : undefined;
  return (
    <Chip size="small" label={waiting ? TEAM_STATUS_NAMES[waiting] : "Answered"} component="span"
      sx={{ ...chipStyle(theme, waiting ? TEAM_STATUS_COLOURS[waiting] : theme.palette.primary.main), height: 18,
        fontSize: "0.7rem", verticalAlign: "middle", "& .MuiChip-label": { px: 0.75 } }} />
  );
}

// PRETOTYPE: under a point the study team answered, their answer as they wrote it; for the group, resolving it, which
// takes it out of the next letter, or following it up, which keeps it there with what is asked next. On its card and
// in the letter alike
export function AnsweredPoint({ issue, write }: {
  issue: ReviewNote;
  write?: (fields: Record<string, string>) => Promise<void>;
}) {
  const [ following, setFollowing ] = useState(false);
  return (
    <Stack spacing={1} onClick={event => event.stopPropagation()}>
      <ResponseBlock answer={issue.teamAnswer} status={issue.teamStatus} />
      {write && (following ? (
        // The reply composer, its follow-up chosen; a reply for the reviewers instead, if chosen there
        <Box sx={{ fontFamily: "fontFamily" }}>
          <Composer
            kinds={[]} saveLabel="Reply" onCancel={() => setFollowing(false)}
            followUp={{ first: true, onSave: async text => {
              await write({ replyTo: issue.id, text, followUp: "true" });
              setFollowing(false);
            } }}
            onSave={async (_kind, text) => {
              await write({ replyTo: issue.id, text });
              setFollowing(false);
            }}
          />
        </Box>
      ) : (
        <Stack direction="row" spacing={1} sx={{ fontFamily: "fontFamily" }}>
          <Button size="small" variant="outlined" onClick={() => void write({ resolve: issue.id })}>Resolve</Button>
          <Button size="small" onClick={() => setFollowing(true)}>Follow up</Button>
        </Stack>
      ))}
    </Stack>
  );
}

// PRETOTYPE: whether one of the group's issues is in the review the study team gets, ticked by default
export function IncludeCheck({ included, onChange, indent = false }: {
  included: boolean;
  onChange: (included: boolean) => Promise<void>;
  // Lined up with the text buttons beside it, which sit out by their padding
  indent?: boolean;
}) {
  const [ saving, setSaving ] = useState(false);
  return (
    <FormControlLabel
      label="Include in review" sx={{ mr: 0, ml: indent ? 0 : -1, "& .MuiFormControlLabel-label": { typography: "body2" } }}
      control={(
        <Checkbox size="small" checked={included} disabled={saving}
          onChange={(_event, checked) => {
            setSaving(true);
            void onChange(checked).finally(() => setSaving(false));
          }} />
      )}
    />
  );
}

// PRETOTYPE: said to an issue's author changing it while the letter uses a colleague's rewording of it, which their
// change replaces
export function RewordingInUse({ issue }: { issue: ReviewNote }) {
  const reword = wordingOf(issue).reword;
  const by = issue.replies.find(reply => reply.path === reword)?.author;
  return issue.mine && by ? (
    <Typography variant="caption" component="p" sx={{ color: "text.secondary" }}>
      The study team will get <PersonName user={by} />&apos;s rewording. Saving your change puts your wording back.
    </Typography>
  ) : null;
}

export function Thread({ replies, onEdit, onRemove, usedWording, original, onAdopt }: {
  replies: Message[];
  onEdit?: (reply: string, text: string) => Promise<void>;
  onRemove?: (reply: string) => Promise<void>;
  // PRETOTYPE: the rewording the letter uses, by path; and, under the letter, which prints it already, the
  // issue's own words and their author, said instead of the wording again
  usedWording?: string;
  original?: { text: string; author: string; at: string };
  // PRETOTYPE: to the issue's author, the rewording the letter uses made the issue's own text
  onAdopt?: (text: string) => Promise<void>;
}) {
  const [ editing, setEditing ] = useState<string>();
  if (replies.length === 0) {
    return null;
  }
  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      {/* PRETOTYPE: as a chat, the reader's replies on the right, the others' on the left */}
      {replies.map(reply => (
        <Box key={reply.path} sx={theme => ({ maxWidth: "85%", alignSelf: reply.mine ? "flex-end" : "flex-start",
          borderRadius: 1.5, px: 1.25, py: 0.5, border: 1,
          ...reply.mine ? bubbleTint(theme, "primary") : { bgcolor: "action.hover", borderColor: "divider" } })}>
          <Stack direction="row" sx={{ alignItems: "center", minHeight: 26 }}>
            <Typography variant="caption" sx={{ color: "text.secondary", flex: 1 }}>
              {/* PRETOTYPE: a rewording headed as what it is, by whom and when, as an issue is */}
              {/* Under the letter, which prints the rewording already, the words it took the place of instead */}
              {reply.path === usedWording && original ? <>
                <Box component="span" sx={{ fontWeight: "fontWeightBold" }}>Original wording</Box>
                {" · "}<PersonName user={original.author} />{" · "}{whenExactly(original.at)}
              </> : reply.reword ? <>
                <Box component="span" sx={{ fontWeight: "fontWeightBold", color: "issue.main" }}>Reworded</Box>
                {" · "}<PersonName user={reply.author} />{" · "}{whenExactly(reply.created)}
              </> : <><PersonName user={reply.author} /> · {when(reply.created)}</>}
              {reply.path === usedWording && !original && (
                <Box component="span" sx={{ ml: 0.75, fontWeight: "fontWeightMedium", color: "issue.main" }}>
                  To the study team
                </Box>
              )}
            </Typography>
            {/* The original wording is not the reader's to change: the rewording is, from the letter's margin */}
            {reply.mine && onEdit && editing !== reply.path && !(reply.path === usedWording && original) && (
              <Tooltip title="Change">
                <IconButton size="small" aria-label="Change the reply" onClick={() => setEditing(reply.path)}>
                  <EditOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            {reply.mine && onRemove && !(reply.path === usedWording && original) && (
              <RemoveButton what="reply" text={reply.text} onRemove={() => onRemove(reply.path)} sx={{ mr: -0.75 }} />
            )}
          </Stack>
          {editing === reply.path && onEdit ? (
            <Composer
              kinds={[]} initialText={reply.text} saveLabel="Save" onCancel={() => setEditing(undefined)}
              onSave={async (_kind, text) => {
                await onEdit(reply.path, text);
                setEditing(undefined);
              }}
            />
          ) : (
            reply.path === usedWording && original ? (
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", color: "text.secondary", fontStyle: "italic" }}>
                “{original.text}”
              </Typography>
            ) : (
              <>
                <Typography variant="body2" sx={{ whiteSpace: "pre-wrap",
                  ...reply.reword ? { fontStyle: "italic" } : {} }}>
                  {reply.reword ? `“${reply.text}”` : reply.text}
                </Typography>
                {reply.path === usedWording && onAdopt && (
                  <Tooltip disableInteractive title="Make it your issue's own text">
                    <Button size="small" variant="text" sx={{ minWidth: 0, px: 0.75, ml: -0.75 }}
                      onClick={() => void onAdopt(reply.text)}>
                      Use this wording
                    </Button>
                  </Tooltip>
                )}
              </>
            )
          )}
        </Box>
      ))}
    </Stack>
  );
}
