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

// PRETOTYPE. The REB's Letter of Review as the study team received it, answered in place: each point's answer under
// it, as a response letter reads, written there as the reviewers write their supporting text, and what it waits on,
// if it waits. Once the answers are sent, the letter with them stays to read.

import { useEffect, useRef, useState, type ReactNode } from "react";

import EditOutlined from "@mui/icons-material/EditOutlined";
import { Box, Chip, IconButton, Stack, TextField, Tooltip, Typography, useTheme } from "@mui/material";

import { chipStyle } from "@iap/frontend-commons/chipStyle";
import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";

import { TEAM_STATUS_COLOURS, TEAM_STATUS_NAMES, type TeamStatus } from "./progressModel";
import LetterPage from "./review/LetterPage";
import { type DraftedLetter } from "./review/rebLetter";
import { type TimelineEntry } from "./review/reviewData";
import TeamConversation from "./TeamConversation";

// Where the team's answer to a point stands
export interface TeamPoint {
  answer?: string;
  status?: TeamStatus;
  // PRETOTYPE: what went between the team and the reviewers about it since it was sent; its conversation, by path,
  // while the team has not read what the reviewers sent there
  timeline?: TimelineEntry[];
  unreadThread?: string;
}

type Save = (fields: { text?: string; status?: string }) => Promise<void>;

const WAITING = [ "sponsor-pending", "needs-pi" ] as const;

// Under a point, the team's answer: written in place, kept on leaving it; where there is none yet, a dashed box to
// write it in; and, while it can be written, what it waits on, in the words of the review status
function Answer({ point, editable, onSave }: { point?: TeamPoint; editable: boolean; onSave: Save }) {
  const theme = useTheme();
  const answer = point?.answer ?? "";
  const waiting = point?.status === "sponsor-pending" || point?.status === "needs-pi" ? point.status : undefined;
  const [ writing, setWriting ] = useState(false);
  const [ draft, setDraft ] = useState(answer);
  const [ failed, setFailed ] = useState<string>();
  // Into the field as soon as it opens, since opening it is asking to write
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (writing) {
      field.current?.focus();
    }
  }, [ writing ]);
  const write = () => {
    setDraft(answer);
    setWriting(true);
  };
  const keep = () => {
    setWriting(false);
    const text = draft.trim();
    if (text !== answer.trim()) {
      setFailed(undefined);
      // What it waits on stays said until it is taken back; else a point answered is answered
      onSave({ text, ...waiting ? {} : { status: text ? "answered" : "" } }).catch((error: unknown) => {
        setFailed(error instanceof Error ? error.message : "Not saved");
        setWriting(true);
      });
    }
  };
  const response = answer && (
    <ResponseBlock answer={answer} status={editable ? undefined : waiting} actions={editable && (
      <Tooltip disableInteractive title="Change your answer">
        <IconButton size="small" aria-label="Change your answer" onClick={write}>
          <EditOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
    )} />
  );
  // Sent without an answer, nothing to say under it
  if (!editable && !answer) {
    return null;
  }
  return (
    <Stack spacing={1} sx={{ mt: 1, ml: "28px" }}>
      {writing && editable ? (
        <Box sx={{ fontFamily: "fontFamily" }}>
          <TextField inputRef={field} multiline minRows={3} fullWidth size="small" label="Your answer" value={draft}
            onChange={event => setDraft(event.target.value)} onBlur={keep}
            error={Boolean(failed)} helperText={failed} sx={{ bgcolor: "background.paper" }} />
        </Box>
      ) : response || (editable && (
        <Box role="button" tabIndex={0} aria-label="Write your answer" onClick={write}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              write();
            }
          }}
          sx={{ px: 1, py: 1, border: "1px dashed", borderColor: "grey.400", borderRadius: 1, cursor: "text",
            color: "grey.600", fontStyle: "italic", fontSize: "0.95rem",
            "&:hover": { bgcolor: theme.alpha(theme.palette.primary.main, 0.06) } }}>
          Write your answer
        </Box>
      ))}
      {editable && (
        <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", alignItems: "center", fontFamily: "fontFamily" }}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>Waiting on</Typography>
          {WAITING.map(status => (
            <Chip key={status} size="small" clickable label={TEAM_STATUS_NAMES[status]}
              variant={waiting === status ? "filled" : "outlined"}
              sx={waiting === status ? chipStyle(theme, TEAM_STATUS_COLOURS[status]) : undefined}
              aria-pressed={waiting === status}
              onClick={() => void onSave({ status: waiting !== status ? status : answer ? "answered" : "" })}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

// PRETOTYPE: the study team's answer to a point, set apart from the board's words as a response letter sets the answers
// apart, with what it waits on, if it waits, and what can be done with it at the end of its heading; as the team and
// the reviewers both read it
export function ResponseBlock({ answer, status, actions, lines }: {
  answer?: string;
  status?: string;
  actions?: ReactNode;
  // Cut short to so many lines, as on a card not open
  lines?: number;
}) {
  const theme = useTheme();
  const waiting = status === "sponsor-pending" || status === "needs-pi" ? status : undefined;
  return (
    <Box sx={{ pl: 1.5, py: 0.75, borderInlineStart: 3, borderColor: "primary.main",
      bgcolor: theme.alpha(theme.palette.primary.main, 0.06), fontSize: "0.95rem", lineHeight: 1.45 }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, minHeight: 26 }}>
        <Box component="span" sx={{ fontWeight: "bold", flex: 1 }}>Response</Box>
        {waiting && (
          <Chip size="small" label={TEAM_STATUS_NAMES[waiting]}
            sx={{ ...chipStyle(theme, TEAM_STATUS_COLOURS[waiting]), height: 20 }} />
        )}
        {actions}
      </Stack>
      {answer && <Box sx={{ whiteSpace: "pre-wrap", pr: 1, ...lines ? getCutShortStyle(lines) : {} }}>{answer}</Box>}
    </Box>
  );
}

export default function TeamLetter({ letter, points, editable, onAnswer, onAsk, onRead, onShow }: {
  letter: DraftedLetter;
  points: Map<string, TeamPoint>;
  // Whether the answers can still be written, as until they are sent
  editable: boolean;
  onAnswer: (id: string, fields: { text?: string; status?: string }) => Promise<void>;
  // PRETOTYPE: asking the reviewers about a point, which goes to them at once
  onAsk?: (id: string, text: string) => Promise<void>;
  onRead?: (threadPath: string) => void;
  // Going to what a point is about, in the submission beside the letter
  onShow: (id: string) => void;
}) {
  const [ selected, setSelected ] = useState<string>();
  return (
    // A page floating on the white, as the reviewers' letter is shown
    <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", p: { xs: 1, sm: 2 } }}>
      <LetterPage
        letter={letter} selected={selected}
        pointAfter={id => (
          <>
            <Box sx={{ ml: "28px" }}>
              <TeamConversation timeline={points.get(id)?.timeline} unreadThread={points.get(id)?.unreadThread}
                onRead={onRead}
                onAsk={onAsk && points.get(id)?.timeline ? text => onAsk(id, text) : undefined} />
            </Box>
            <Answer point={points.get(id)} editable={editable} onSave={fields => onAnswer(id, fields)} />
          </>
        )}
        onSelect={id => {
          setSelected(id);
          onShow(id);
        }}
      />
    </Box>
  );
}
