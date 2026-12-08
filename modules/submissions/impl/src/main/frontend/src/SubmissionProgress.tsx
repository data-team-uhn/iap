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

import { Fragment, useState, type ReactElement } from "react";

import CancelOutlined from "@mui/icons-material/CancelOutlined";
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import RadioButtonUncheckedOutlined from "@mui/icons-material/RadioButtonUncheckedOutlined";
import ReplyOutlined from "@mui/icons-material/ReplyOutlined";
import SendOutlined from "@mui/icons-material/SendOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import { Box, Button, Chip, LinearProgress, Link, Stack, TextField, Tooltip, Typography, useTheme } from "@mui/material";

import { chipStyle } from "@iap/frontend-commons/chipStyle";
import { type SerializedNode, childrenOfType } from "@iap/frontend-commons/serializedNode";

import {
  isAnswered,
  progressOf,
  reviewsOf,
  STAGE_NAMES,
  studyOf,
  TEAM_STATUS_COLOURS,
  TEAM_STATUS_NAMES,
  type ProgressApproval,
  type ProgressIssue,
  type ProgressRow,
  type Stage,
  FINAL_STAGES,
} from "./progressModel";
import Countdown from "./review/Countdown";
import { NATURE_NAMES } from "./review/reviewData";
import { type ApprovalRequirement } from "./submissionForm";
import TeamConversation from "./TeamConversation";

// Each stage as the tags look, in the colours and with the icons of the lifecycle and approval tags it stands for:
// not started as a draft, in review, sent back as changes requested, approved, rejected
const STAGE_LOOKS: Record<Stage, { color: string; icon: ReactElement }> = {
  "not-started": { color: "#4c5670", icon: <RadioButtonUncheckedOutlined /> },
  "in-review": { color: "#55408f", icon: <VisibilityOutlined /> },
  back: { color: "#8a5410", icon: <ReplyOutlined /> },
  answered: { color: "#55408f", icon: <VisibilityOutlined /> },
  approved: { color: "#2e7d32", icon: <TaskAltOutlined /> },
  reviewed: { color: "#2e7d32", icon: <FactCheckOutlined /> },
  rejected: { color: "#8e1b29", icon: <CancelOutlined /> },
};

function StageChip({ stage }: { stage: Stage }) {
  const theme = useTheme();
  const { color, icon } = STAGE_LOOKS[stage];
  return <Chip size="small" icon={icon} label={STAGE_NAMES[stage]}
    sx={{ ...chipStyle(theme, color), justifySelf: "start", "& .MuiChip-icon": { color: "inherit" } }} />;
}


// What the team can do with the points: answer one, or say what it waits on; and see the part it is about
export interface Answering {
  editable: boolean;
  // Sending a group its answers, when the team has a task answering it
  canSend: (approval: string) => boolean;
  onSend: (approval: string) => Promise<void>;
  onAnswer: (issue: ProgressIssue, fields: { text?: string; status?: string }) => Promise<void>;
  about: (issue: ProgressIssue) => string | undefined;
  onShow: (issue: ProgressIssue) => void;
  // PRETOTYPE: asking the reviewers about a point, which goes to them at once; and saying the team read its
  // conversation
  onAsk?: (issue: ProgressIssue, text: string) => Promise<void>;
  onRead?: (threadPath: string) => void;
  // PRETOTYPE: the group whose points are answered in its Letter of Review, opened in its own mode, by approval name
  letter?: { approval: string; onOpen: () => void };
}

// PRETOTYPE. One point a group sent the study back with: what kind it is, what it says, what it is about, leading
// there; then the team's answer, kept on leaving the box, and what it waits on, if it waits
function Point({ issue, number, answering }: { issue: ProgressIssue; number: number; answering: Answering }) {
  const theme = useTheme();
  const [ draft, setDraft ] = useState(issue.answer ?? "");
  const [ kept, setKept ] = useState(issue.answer);
  if (issue.answer !== kept) {
    setKept(issue.answer);
    setDraft(issue.answer ?? "");
  }
  const [ failed, setFailed ] = useState<string>();
  const save = (fields: { text?: string; status?: string }) => answering.onAnswer(issue, fields)
    .then(() => setFailed(undefined),
      (error: unknown) => setFailed(error instanceof Error ? error.message : "Not saved"));
  const waiting = issue.status === "sponsor-pending" || issue.status === "needs-pi" ? issue.status : undefined;
  const keep = () => {
    const text = draft.trim();
    if (text !== (issue.answer ?? "")) {
      void save({ text, ...waiting ? {} : { status: text ? "answered" : "" } });
    }
  };
  const about = answering.about(issue);
  const kind = [ issue.nature && NATURE_NAMES[issue.nature], issue.severity && issue.nature === "required-change"
    ? issue.severity[0].toUpperCase() + issue.severity.slice(1) : undefined ].filter(Boolean).join(" · ");
  return (
    <Box component="li" sx={{ display: "flex", gap: 1, py: 1.25, borderTop: 1, borderColor: "divider" }}>
      <Typography variant="body2" sx={{ fontWeight: "fontWeightBold", minWidth: 20 }}>{number}.</Typography>
      <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ gap: 1, alignItems: "center", flexWrap: "wrap" }}>
          {kind && <Typography variant="caption" sx={{ color: "text.secondary" }}>{kind}</Typography>}
          {isAnswered(issue) && issue.status && (
            <Chip size="small" label={TEAM_STATUS_NAMES[issue.status]}
              sx={{ ...chipStyle(theme, TEAM_STATUS_COLOURS[issue.status]) }} />
          )}
        </Stack>
        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{issue.text}</Typography>
        {about && (
          <Link component="button" variant="caption" sx={{ alignSelf: "flex-start", textAlign: "start" }}
            onClick={() => answering.onShow(issue)}>
            {`About “${about}”`}
          </Link>
        )}
        <TeamConversation timeline={issue.timeline} unreadThread={issue.unread ? issue.threadPath : undefined}
          onRead={answering.onRead}
          onAsk={answering.onAsk && issue.timeline ? text => answering.onAsk?.(issue, text) ?? Promise.resolve()
            : undefined} />
        {answering.editable ? (
          <>
            <TextField multiline minRows={2} fullWidth size="small" label="Your answer" value={draft}
              onChange={event => setDraft(event.target.value)} onBlur={keep}
              error={Boolean(failed)} helperText={failed} sx={{ bgcolor: "background.paper" }} />
            <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", alignItems: "center" }}>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>Waiting on</Typography>
              {([ "sponsor-pending", "needs-pi" ] as const).map(status => (
                <Chip key={status} size="small" clickable label={TEAM_STATUS_NAMES[status]}
                  variant={waiting === status ? "filled" : "outlined"}
                  sx={waiting === status ? chipStyle(theme, TEAM_STATUS_COLOURS[status]) : undefined}
                  aria-pressed={waiting === status}
                  onClick={() => void save({ status: waiting !== status ? status : draft.trim() ? "answered" : "" })}
                />
              ))}
            </Stack>
          </>
        ) : issue.answer && (
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", pl: 1.5, borderInlineStart: 2,
            borderColor: "divider" }}>
            {issue.answer}
          </Typography>
        )}
      </Stack>
    </Box>
  );
}

// The points of a round, numbered, with how many are answered; while they wait on the team, the way to send the group
// its answers, once the team has said something about each
function Points({ row, issues, answering, open, label = "The points" }: {
  row: ProgressRow;
  issues: ProgressIssue[];
  answering: Answering;
  open: boolean;
  label?: string;
}) {
  const answered = issues.filter(isAnswered).length;
  const [ shown, setShown ] = useState(open);
  const [ sending, setSending ] = useState(false);
  const [ failed, setFailed ] = useState<string>();
  const sendable = answering.editable && answering.canSend(row.name);
  const send = () => {
    setSending(true);
    answering.onSend(row.name)
      .then(() => setFailed(undefined), (error: unknown) => setFailed(error instanceof Error ? error.message
        : "Not sent"))
      .finally(() => setSending(false));
  };
  const button = (
    <Button variant="contained" size="small" startIcon={<SendOutlined />} onClick={send}
      disabled={sending || answered < issues.length}>
      {`Send your answers to ${row.label}`}
    </Button>
  );
  return (
    <Box sx={{ gridColumn: "1 / -1", alignSelf: "stretch" }}>
      <Link component="button" variant="body2" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {shown ? `Hide ${label.toLowerCase()}` : `${label} (${answered} of ${issues.length} answered)`}
      </Link>
      {shown && (
        <Box component="ol" sx={{ listStyle: "none", m: 0, mt: 1, p: 0 }}>
          {issues.map((issue, index) => (
            <Point key={issue.id} issue={issue} number={index + 1} answering={answering} />
          ))}
        </Box>
      )}
      {sendable && (
        <Stack spacing={0.5} sx={{ alignItems: "flex-start", pt: 1.25, borderTop: shown ? 1 : 0,
          borderColor: "divider" }}>
          {answered < issues.length
            ? <Tooltip title="Answer each point first" disableInteractive><span>{button}</span></Tooltip>
            : button}
          {failed && <Typography variant="caption" sx={{ color: "error.main" }}>{failed}</Typography>}
        </Stack>
      )}
    </Box>
  );
}

// One group's line: its name, its stage, what happened when, and the letter it sent, unfolded under the line; while
// it waits on the team, or on the team's answers, the points it sent back
function Row({ row, answering }: { row: ProgressRow; answering?: Answering }) {
  const [ open, setOpen ] = useState(false);
  return (
    <>
      <Typography sx={{ fontWeight: "fontWeightMedium" }}>{row.label}</Typography>
      <StageChip stage={row.stage} />
      {/* What happened when, and, while the group's clock runs, how long it has left */}
      <Box>
        {row.detail && <Typography variant="body2" sx={{ color: "text.secondary" }}>{row.detail}</Typography>}
        {row.clock && <Countdown due={row.clock.due} pausedAt={undefined} variant="caption" />}
      </Box>
      <Box>
        {/* PRETOTYPE: a Letter of Review opens in its own mode, its points answered in it */}
        {answering?.letter?.approval === row.name ? (
          <Link component="button" variant="body2" onClick={answering.letter.onOpen}>Open the Letter of Review</Link>
        ) : row.letter && (
          <Link component="button" variant="body2" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? row.letter.action.replace("Read", "Hide") : row.letter.action}
          </Link>
        )}
      </Box>
      {open && row.letter && (
        <Typography variant="body2" sx={{ gridColumn: "1 / -1", whiteSpace: "pre-wrap", p: 2, mb: 1,
          border: 1, borderColor: "divider", borderRadius: 1 }}>
          {row.letter.text}
        </Typography>
      )}
      {answering && row.issues && row.issues.length > 0 && answering.letter?.approval !== row.name && (
        <Points row={row} issues={row.issues}
          answering={{ ...answering, editable: answering.editable && row.stage === "back" }}
          open={row.stage === "back"} />
      )}
      {/* PRETOTYPE: the questions the group asked while it reviews, answered one by one as the study stays with it,
          with nothing to send back, until it is done */}
      {answering && row.asked && row.asked.length > 0 && (
        <Points row={row} issues={row.asked} label="Questions asked"
          answering={{ ...answering, editable: !FINAL_STAGES.includes(row.stage), canSend: () => false }}
          open={!FINAL_STAGES.includes(row.stage) && row.asked.some(issue => !isAnswered(issue))} />
      )}
    </>
  );
}

// PRETOTYPE. Where a sent study stands with each group whose approval it needs: a bar of the groups done, and a line
// per group, with its own review clock while it runs.
export default function SubmissionProgress({ submission, approvals, compact = false, answering }: {
  submission: SerializedNode;
  approvals: ApprovalRequirement[];
  // Stacked line by line, as on a phone, where it has a narrow column of its own beside the page
  compact?: boolean;
  // PRETOTYPE: answering the points the groups sent the study back with
  answering?: Answering;
}) {
  const schemaVersion = submission.schemaVersion as SerializedNode | undefined;
  const settings = new Map((schemaVersion ? childrenOfType(schemaVersion, "sch/ApprovalRequirement") : [])
    .map(node => [ String(node["@name"]), node ]));
  const groups: ProgressApproval[] = approvals.map(approval => ({
    name: approval.name,
    path: approval.path,
    label: approval.label,
    consulting: settings.get(approval.name)?.consulting === true,
    lettered: Boolean(settings.get(approval.name)?.letterTemplate),
  }));
  const { rows, done } = progressOf(groups, reviewsOf(submission), studyOf(submission, groups));

  return (
    <Stack sx={{ gap: 2 }}>
      <Box>
        <Stack direction="row" sx={{ alignItems: "baseline", gap: 1 }}>
          <Typography variant="caption" sx={{ ml: "auto", color: "text.secondary", whiteSpace: "nowrap" }}>
            {done} of {rows.length} complete
          </Typography>
        </Stack>
        <LinearProgress variant="determinate" value={rows.length ? done / rows.length * 100 : 0}
          aria-label="Reviews complete" sx={{ mt: 0.75, borderRadius: 1 }} />
      </Box>
      {/* One grid for all the lines, so that names, stages and dates line up; a phone stacks each line */}
      <Box sx={compact ? { display: "flex", flexDirection: "column", gap: 0.5, alignItems: "flex-start" } : {
        display: { xs: "flex", sm: "grid" }, flexDirection: "column", gap: { xs: 0.5, sm: 1.5 },
        columnGap: { sm: 3 }, gridTemplateColumns: { sm: "max-content max-content max-content 1fr" },
        alignItems: { xs: "flex-start", sm: "center" } }}>
        {rows.map((row, index) => (
          <Fragment key={row.name}>
            {index > 0 && <Box sx={{ display: compact ? "block" : { sm: "none" }, alignSelf: "stretch", borderTop: 1,
              borderColor: "divider", my: 1 }} />}
            <Row row={row} answering={answering} />
          </Fragment>
        ))}
      </Box>
    </Stack>
  );
}
