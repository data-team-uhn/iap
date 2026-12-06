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

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";

import AddCommentOutlined from "@mui/icons-material/AddCommentOutlined";
import AddOutlined from "@mui/icons-material/AddOutlined";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import EditNoteOutlined from "@mui/icons-material/EditNoteOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import ForwardToInboxOutlined from "@mui/icons-material/ForwardToInboxOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import { Box, Button, FormControlLabel, IconButton, Link, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";

import { compareText } from "@iap/frontend-commons/diff/contentDiffModel";
import TextDiff from "@iap/frontend-commons/diff/TextDiff";
import { messageOf } from "@iap/frontend-commons/requestFailure";

import Composer from "./Composer";
import { EmptyBox } from "./IssuesGrid";
import LetterPage from "./LetterPage";
import { AnsweredPoint, IncludeCheck, RewordingInUse, SentLock, Thread } from "./NoteCard";
import { PersonName, usePersonName } from "./people";
import { remarksOf } from "./rebLetter";
import RemoveButton from "./RemoveButton";
import { NATURE_NAMES, wordingOf, type IssueChange, type ReviewNote } from "./reviewData";

import type { DraftedLetter } from "./rebLetter";
import type { ReviewDoing } from "./ReviewPanel";

// The letter asking for changes, drawn from the reviewer's issues, and what can be done with it
export interface LetterWriting {
  draft: DraftedLetter;
  // Shows it as it is sent, to send it
  send: () => void;
  sendLabel?: string;
  // PRETOTYPE: the other ways it can go, as the Chair returning it to its coordinator or sending the study to the
  // board, each with why it cannot now
  alternatives?: { label: string; onClick: () => void; blocked?: string }[];
  // Why it cannot be sent now, as when the review waits on no decision
  sendBlocked?: string;
  // PRETOTYPE: what the reviewer adds after the points, as written, and keeping what they write; read-only without
  // a way to keep it, as for the Chair
  remarks: string;
  onRemarks?: (text: string) => Promise<void>;
  // PRETOTYPE: for the Chair, commenting on a point, and what the letter is to them; a word above it, such as the
  // Chair's note on a letter returned
  replyLabel?: string;
  description?: string;
  notice?: ReactNode;
  // PRETOTYPE: whether its points can be removed here, which only their author can; this is the group writing it, as
  // the Chair does not: a colleague's point is reworded rather than changed, and any can be left out
  removable?: boolean;
  // PRETOTYPE: the group's issues left out of it, to put back
  leftOut?: ReviewNote[];
  // PRETOTYPE: how many points the study team answered that wait on the group, and those it resolved, to reopen
  answered?: number;
  resolved?: ReviewNote[];
}

// PRETOTYPE. The bar over the Letter of Review's own mode: what it is, whether the page beside it shows the notes issues
// can be made of, what can be done with the letter, and the way out of it, which Esc and the browser's Back also take
export function LetterBar({ letter, onClose, notesShown, onNotesShown }: {
  letter: LetterWriting;
  onClose: () => void;
  notesShown: boolean;
  onNotesShown: (shown: boolean) => void;
}) {
  const points = letter.draft.sections.flatMap(section => section.points).length;
  const buttons = [
    ...(letter.alternatives ?? []).map(one => ({ blocked: one.blocked, button: (
      <Button variant="outlined" size="small" disabled={Boolean(one.blocked)} onClick={one.onClick}>{one.label}</Button>
    ) })),
    { blocked: letter.sendBlocked, button: (
      <Button data-tour="letter-send" variant="contained" size="small" startIcon={<ForwardToInboxOutlined />}
        disabled={Boolean(letter.sendBlocked)} onClick={letter.send}>
        {letter.sendLabel ?? "Send"}
      </Button>
    ) },
  ];
  return (
    <LetterHeader onClose={onClose} summary={<>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {points === 1 ? "1 issue" : `${points} issues`}
        {/* PRETOTYPE: how many the study team answered, for the group to resolve or follow up */}
        {(letter.answered ?? 0) > 0 && ` · ${letter.answered} answered to check`}
        {/* PRETOTYPE: and how many resolved, leading to where they are reopened */}
        {(letter.resolved?.length ?? 0) > 0 && (
          <>
            {" · "}
            <Link component="button" variant="body2" sx={{ verticalAlign: "baseline" }}
              onClick={() => document.getElementById("letter-resolved")
                ?.scrollIntoView({ block: "start", behavior: "smooth" })}>
              {letter.resolved?.length} resolved
            </Link>
          </>
        )}
        {/* PRETOTYPE: and how many of the group's issues are not in the review, leading to where they are put in again */}
        {(letter.leftOut?.length ?? 0) > 0 && (
          <>
            {" · "}
            <Link component="button" variant="body2" sx={{ verticalAlign: "baseline" }}
              onClick={() => document.getElementById("letter-left-out")
                ?.scrollIntoView({ block: "start", behavior: "smooth" })}>
              {letter.leftOut?.length} not in review
            </Link>
          </>
        )}
      </Typography>
      {/* Over the page it shows or hides them on; the letter's own issues stay marked either way */}
      <FormControlLabel data-tour="letter-notes" label="Show notes" sx={{ ml: 1, mr: 0 }}
        control={<Switch size="small" checked={notesShown} onChange={event => onNotesShown(event.target.checked)} />} />
    </>}>
      {buttons.map(({ blocked, button }, index) => (blocked
        ? <Tooltip key={index} disableInteractive title={blocked}><span>{button}</span></Tooltip>
        : <Fragment key={index}>{button}</Fragment>))}
    </LetterHeader>
  );
}

// PRETOTYPE: the header of a letter's own mode, heading its workspace, right on top of it and tinted as the review's
// header is, so closing it reads as closing all of it: what it is, what it says of the letter, what can be done with
// it, and the way out of it
export function LetterHeader({ summary, onClose, children }: {
  summary?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Stack direction="row" component="header"
      sx={{ alignItems: "center", gap: 1.5, flexWrap: "wrap", flexShrink: 0, px: 2, py: 1, borderRadius: 1,
        borderBottomLeftRadius: 0, borderBottomRightRadius: 0, bgcolor: "background.tinted", border: 1,
        borderBottom: 0, borderColor: "divider" }}>
      <ForwardToInboxOutlined sx={{ color: "primary.main" }} />
      <Typography variant="h6" component="h2" sx={{ lineHeight: 1.2 }}>Letter of Review</Typography>
      {summary}
      <Box sx={{ flex: 1 }} />
      {children}
      {/* Said in words, but on a phone, where the room is short */}
      <Button data-tour="letter-close" startIcon={<CloseOutlined />} onClick={onClose}
        sx={{ display: { xs: "none", sm: "inline-flex" } }}>
        Close letter
      </Button>
      <Tooltip disableInteractive title="Close letter">
        <IconButton data-tour="letter-close" aria-label="Close letter" onClick={onClose}
          sx={{ display: { sm: "none" } }}>
          <CloseOutlined />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

const anchored = (note: ReviewNote) => note.subjects.length > 0 || Boolean(note.passage);

// PRETOTYPE. The Letter of Review as it will print, its points the reviewer's issues, changed where they are in it: a
// point chosen shows where it was raised, on the page beside, and the tools to change it, remove it or, for the Chair,
// comment on it, with what was said about it under it. The reviewer's own paragraph after the points is written in its
// place too. A mark followed on the page beside chooses its point
export function LetterPane({ letter, issues, doing, pick, onShowIssue }: {
  letter: LetterWriting;
  // The issues the letter is drawn from, by id
  issues: Map<string, ReviewNote>;
  doing: ReviewDoing;
  pick?: { id: string; at: number };
  onShowIssue: (issue: ReviewNote) => void;
}) {
  const [ selected, setSelected ] = useState<string>();
  const [ editing, setEditing ] = useState<string>();
  // PRETOTYPE: a colleague's point being given a wording, which the letter then uses, their words left as they are
  const [ rewording, setRewording ] = useState<string>();
  const [ replying, setReplying ] = useState<string>();
  const [ picked, setPicked ] = useState(pick);
  if (pick !== picked) {
    setPicked(pick);
    setSelected(pick?.id);
  }
  useEffect(() => {
    if (picked) {
      document.getElementById(`letter-point-${picked.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [ picked ]);
  const choose = (id: string) => {
    setSelected(id);
    const issue = issues.get(id);
    if (issue && anchored(issue)) {
      onShowIssue(issue);
    }
  };
  const pointIds = letter.draft.sections.flatMap(section => section.points.map(point => point.id));
  const points = pointIds.length;
  const removable = letter.removable ?? true;
  // PRETOTYPE: an issue being added from the letter, written in place. A point new to the letter, added here or on
  // the page beside, is chosen and brought into view, wherever its section put it
  const [ adding, setAdding ] = useState(false);
  const [ known, setKnown ] = useState(() => new Set(pointIds));
  const [ shownAdded, setShownAdded ] = useState<string>();
  const added = pointIds.filter(id => !known.has(id)).at(-1);
  if (pointIds.length !== known.size || added) {
    setKnown(new Set(pointIds));
    if (added) {
      setSelected(added);
      setShownAdded(added);
    }
  }
  useEffect(() => {
    if (shownAdded) {
      document.getElementById(`letter-point-${shownAdded}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [ shownAdded ]);

  const tools = (id: string) => {
    const issue = issues.get(id);
    if (!issue) {
      return null;
    }
    if (issue.sent) {
      return <SentLock sent={issue.sent} />;
    }
    // PRETOTYPE: the group writing it rewords a colleague's point instead of changing it, and can leave any out
    const theirs = removable && !issue.mine;
    return (
      <>
        <Tooltip disableInteractive title={theirs ? "Reword" : "Change"} placement="right">
          <IconButton size="small" aria-label={theirs ? "Reword" : "Change"} onClick={() => {
            setSelected(id);
            if (theirs) {
              setRewording(id);
            } else {
              setEditing(id);
            }
          }}>
            {theirs ? <EditNoteOutlined fontSize="small" /> : <EditOutlined fontSize="small" />}
          </IconButton>
        </Tooltip>
        {removable && issue.mine && (
          <RemoveButton what="issue" text={issue.text} onRemove={() => doing.removeIssue(issue)} />
        )}
        {removable && (
          <Tooltip disableInteractive title="Take out of the review" placement="right">
            <IconButton size="small" aria-label="Take out of the review"
              onClick={() => void doing.actions.write({ leaveOut: id })}>
              <VisibilityOffOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {letter.replyLabel && (
          <Tooltip disableInteractive title={letter.replyLabel} placement="right">
            <IconButton size="small" aria-label={letter.replyLabel} onClick={() => {
              setSelected(id);
              setReplying(id);
            }}>
              <AddCommentOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </>
    );
  };
  // What was said about a point, under it once chosen, in the screen's own type rather than the letter's
  const notes = (id: string) => {
    const issue = issues.get(id);
    if (!issue) {
      return null;
    }
    const change = issue.change && !issue.sent ? issue.change : undefined;
    const said = Boolean(change) || issue.replies.length > 0 || replying === id;
    return said && (
      <Stack spacing={1} sx={{ typography: "body2", fontFamily: "fontFamily", mt: 1, ml: "28px", p: 1.25,
        borderRadius: 1, bgcolor: "grey.100", color: "text.primary" }}>
        {change && <ChairChange issue={issue} change={change} />}
        {issue.replies.length > 0 && (
          <Thread replies={issue.replies} onEdit={(reply, text) => doing.editReply(reply, text)}
            onRemove={reply => doing.removeReply(reply)} usedWording={wordingOf(issue).reword}
            original={{ text: issue.text, author: issue.author, at: issue.editedAt ?? issue.created }} />
        )}
        {replying === id && (
          <Composer
            kinds={[]} saveLabel={letter.replyLabel ?? "Reply"} onCancel={() => setReplying(undefined)}
            onSave={async (_kind, text) => {
              await doing.reply(issue, text);
              setReplying(undefined);
            }}
          />
        )}
      </Stack>
    );
  };
  const editor = (id: string) => {
    const issue = issues.get(id);
    if (rewording === id && issue) {
      return (
        <Box sx={{ fontFamily: "fontFamily", py: 0.5 }}>
          <Composer
            kinds={[]} initialText={wordingOf(issue).text} saveLabel="Use this wording"
            onCancel={() => setRewording(undefined)}
            onSave={async (_kind, text) => {
              await doing.actions.write({ replyTo: id, text, reword: "true" });
              setRewording(undefined);
            }}
          />
        </Box>
      );
    }
    if (editing !== id || !issue) {
      return undefined;
    }
    return (
      <Box sx={{ fontFamily: "fontFamily", py: 0.5 }}>
        <RewordingInUse issue={issue} />
        <Composer
          kinds={[ "issue" ]} initialText={issue.text} initialSeverity={issue.severity} initialNature={issue.nature}
          initialTopic={issue.topicPath ?? ""} initialCitation={issue.citation} saveLabel="Save"
          onCancel={() => setEditing(undefined)}
          onSave={async (_kind, text, severity, topic, nature, citation) => {
            await doing.editIssue(issue, text, severity, topic, nature, citation);
            setEditing(undefined);
          }}
        />
      </Box>
    );
  };

  return (
    // PRETOTYPE: a click on the letter away from its points, their tools and what is written, lets the point chosen go
    <Box onClick={event => {
      if (event.target instanceof Element && !event.target.closest(
        "[id^='letter-point-'], button, a, input, textarea, [role='button'], [role='dialog']")) {
        setSelected(undefined);
      }
    }} sx={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column" }}>
      {(letter.notice !== undefined || letter.description !== undefined || points === 0) && (
        <Stack spacing={1.5} sx={{ px: { xs: 1, sm: 2 }, pt: 2 }}>
          {letter.notice}
          {letter.description && (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>{letter.description}</Typography>
          )}
          {points === 0 && <EmptyBox>No issues to send yet</EmptyBox>}
        </Stack>
      )}
      {/* A page floating on the white, as the document viewer shows its pages, with room around it for its shadow and
          beside it for the tools of the point chosen */}
      <Box sx={{ p: { xs: 1, sm: 2 } }}>
        <LetterPage
          letter={letter.draft} selected={selected} onSelect={choose}
          pointTools={tools} pointNotes={notes} pointEditor={editor}
          // PRETOTYPE: under a point the study team answered, their answer, and, for the group, resolving it or
          // following it up
          pointAfter={id => {
            const issue = issues.get(id);
            const answered = Boolean(issue?.teamAnswer) || Boolean(issue?.teamStatus);
            return issue && answered && issue.sent && !issue.done && (
              <Box sx={{ mt: 1, ml: "28px" }}>
                <AnsweredPoint issue={issue} write={removable ? doing.actions.write : undefined} />
              </Box>
            );
          }}
          remarks={<>
            {/* PRETOTYPE: an issue added from the letter, for whoever writes it, goes where its section is */}
            {letter.onRemarks && (adding ? (
              // Written where it is asked for, as an issue is changed in place
              <Box sx={{ fontFamily: "fontFamily", mb: 2 }}>
                <Composer
                  kinds={[ "issue" ]} saveLabel="Add issue" onCancel={() => setAdding(false)}
                  onSave={async (_kind, text, severity, topic, nature, citation) => {
                    await doing.addIssue(topic === "" ? undefined : topic, text, severity, nature, { citation });
                    setAdding(false);
                  }}
                />
              </Box>
            ) : (
              <Button data-tour="letter-add" size="small" variant="outlined" startIcon={<AddOutlined />}
                onClick={() => setAdding(true)}
                sx={{ fontFamily: "fontFamily", mb: 2 }}>
                Add an issue
              </Button>
            ))}
            <Remarks letter={letter} />
          </>}
        />
      </Box>
      {/* PRETOTYPE: the group's issues not in the review, under it, each ticked back in from here */}
      {removable && (letter.leftOut?.length ?? 0) > 0 && (
        <Stack id="letter-left-out" spacing={1} sx={{ px: { xs: 1, sm: 2 }, pb: 2, scrollMarginTop: 8 }}>
          <Typography variant="subtitle2" component="h3">
            Not in review ({letter.leftOut?.length})
          </Typography>
          {letter.leftOut?.map(issue => (
            <Stack key={issue.id} direction="row" sx={{ gap: 1, alignItems: "flex-start", p: 1, borderRadius: 1,
              bgcolor: "background.muted" }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>{wordingOf(issue).text}</Typography>
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  Taken out by <PersonName user={issue.leftOutBy ?? ""} />
                </Typography>
              </Box>
              <IncludeCheck included={false} onChange={() => doing.actions.write({ putBack: issue.id })} />
            </Stack>
          ))}
        </Stack>
      )}
      {/* PRETOTYPE: the points the group resolved once the study team answered, out of the letter, each reopened from
          here */}
      {(letter.resolved?.length ?? 0) > 0 && (
        <Stack id="letter-resolved" spacing={1} sx={{ px: { xs: 1, sm: 2 }, pb: 2, scrollMarginTop: 8 }}>
          <Typography variant="subtitle2" component="h3">Resolved ({letter.resolved?.length})</Typography>
          {letter.resolved?.map(issue => (
            <Stack key={issue.id} direction="row" sx={{ gap: 1, alignItems: "flex-start", p: 1, borderRadius: 1,
              bgcolor: "background.muted" }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>{wordingOf(issue).text}</Typography>
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  Resolved by <PersonName user={issue.resolvedBy ?? ""} />
                </Typography>
              </Box>
              {removable && (
                <Button size="small" onClick={() => void doing.actions.write({ unresolve: issue.id })}>Reopen</Button>
              )}
            </Stack>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// PRETOTYPE: the reviewer's own paragraph after the points, where it prints: written there, kept on leaving it; where
// there is none yet, a place to add it, for whoever can
function Remarks({ letter }: { letter: LetterWriting }) {
  const [ writing, setWriting ] = useState(false);
  const [ remarks, setRemarks ] = useState(letter.remarks);
  const [ kept, setKept ] = useState(letter.remarks);
  if (letter.remarks !== kept) {
    setKept(letter.remarks);
    setRemarks(letter.remarks);
  }
  const [ failed, setFailed ] = useState<string>();
  // Into the field as soon as it opens, since opening it is asking to write
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (writing) {
      field.current?.focus();
    }
  }, [ writing ]);
  const keep = () => {
    setWriting(false);
    if (remarks.trim() !== letter.remarks.trim()) {
      setFailed(undefined);
      letter.onRemarks?.(remarks.trim()).catch((error: unknown) => {
        setFailed(messageOf(error));
        setWriting(true);
      });
    }
  };
  const paragraphs = remarksOf(remarks);
  if (writing && letter.onRemarks) {
    return (
      <Box sx={{ mb: 2, fontFamily: "fontFamily" }}>
        <TextField
          inputRef={field} multiline minRows={3} fullWidth size="small" label="Supporting text (optional)"
          value={remarks} onChange={event => setRemarks(event.target.value)} onBlur={keep}
          error={Boolean(failed)} helperText={failed ?? "A blank line starts a new paragraph."}
        />
      </Box>
    );
  }
  if (!letter.onRemarks) {
    return paragraphs.map(paragraph => <Box key={paragraph} component="p" sx={{ whiteSpace: "pre-wrap" }}>{paragraph}</Box>);
  }
  return (
    <Box
      role="button" tabIndex={0} aria-label={paragraphs.length > 0 ? "Change the supporting text" : "Add supporting text"}
      onClick={() => setWriting(true)}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setWriting(true);
        }
      }}
      sx={theme => ({ mx: -1, px: 1, pt: 0.5, mb: 1.5, borderRadius: 1, cursor: "text", "& p:last-of-type": { mb: 0.5 },
        "&:hover": { bgcolor: theme.alpha(theme.palette.primary.main, 0.06) },
        // Where there is none yet, a dashed box whose edge lines up with the button over it, its words inside it
        ...paragraphs.length === 0 ? { mx: 0, border: "1px dashed", borderColor: "grey.400", py: 1, mb: 2,
          color: "grey.600", fontStyle: "italic" } : {} })}
    >
      {paragraphs.length > 0
        ? paragraphs.map(paragraph => <Box key={paragraph} component="p" sx={{ whiteSpace: "pre-wrap" }}>{paragraph}</Box>)
        : "Add supporting text (optional)"}
    </Box>
  );
}

// PRETOTYPE: what the Chair changed in an issue they did not write, as the coordinator wrote it and as it reads now
function ChairChange({ issue, change }: { issue: ReviewNote; change: IssueChange }) {
  const by = usePersonName(change.by);
  const severityWas = change.severityBefore !== issue.severity ? change.severityBefore : undefined;
  const natureWas = change.natureBefore && change.natureBefore !== issue.nature ? change.natureBefore : undefined;
  return (
    <Box>
      <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mb: 0.5 }}>
        {`Changed by ${by}${change.at ? ` on ${new Date(change.at).toLocaleDateString(undefined,
          { month: "short", day: "numeric" })}` : ""}`}
        {natureWas ? ` · was a ${NATURE_NAMES[natureWas].toLowerCase()}` : ""}
        {severityWas ? ` · was ${severityWas}` : ""}
      </Typography>
      {change.textBefore === issue.text
        ? <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{issue.text}</Typography>
        : <TextDiff lines={compareText(change.textBefore, issue.text)} />}
    </Box>
  );
}
