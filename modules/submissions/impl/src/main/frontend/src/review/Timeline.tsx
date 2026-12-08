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

import { useState } from "react";

import EditOutlined from "@mui/icons-material/EditOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import { Box, Chip, IconButton, Stack, Tooltip, Typography, useTheme } from "@mui/material";

import { chipStyle } from "@iap/frontend-commons/chipStyle";

import { TEAM_STATUS_COLOURS, TEAM_STATUS_NAMES } from "../progressModel";
import Composer from "./Composer";
import { PersonName } from "./people";
import RemoveButton from "./RemoveButton";
import { shortDate, type TimelineEntry } from "./reviewData";

// PRETOTYPE. A point's conversation as one timeline, oldest first: the point as the study team was sent it, what went
// between the reviewers and the team since, and, tinted and locked, what the reviewers said among themselves, which
// the team never sees. A message one side holds until its next round says so. The reader's own words that did not go
// to the team yet can be changed or taken back in place.

const isTeamStatus = (status: string | undefined): status is keyof typeof TEAM_STATUS_NAMES =>
  status !== undefined && status in TEAM_STATUS_NAMES;

function StatusChip({ status }: { status: keyof typeof TEAM_STATUS_NAMES }) {
  const theme = useTheme();
  return (
    <Chip size="small" component="span" label={TEAM_STATUS_NAMES[status]}
      sx={{ ...chipStyle(theme, TEAM_STATUS_COLOURS[status]), height: 18, fontSize: "0.7rem", ml: 0.75,
        verticalAlign: "middle", "& .MuiChip-label": { px: 0.75 } }} />
  );
}

// What heads an entry, as the study team reads it: from the reviewers, or their own
function TeamHeading({ entry }: { entry: TimelineEntry }) {
  if (entry.side === "team") {
    return <>
      <Box component="span" sx={{ fontWeight: "fontWeightBold" }}>You</Box>
      {" · "}{entry.held ? "not sent yet, goes when you send your answers" : shortDate(entry.sentAt ?? entry.created)}
      {isTeamStatus(entry.status) && <StatusChip status={entry.status} />}
    </>;
  }
  return <>
    <Box component="span" sx={{ fontWeight: "fontWeightBold", color: "issue.main" }}>
      {entry.first ? "From the reviewers" : "Reviewers"}
    </Box>
    {" · "}{entry.round && entry.first ? `round ${String(entry.round)}, ` : ""}{shortDate(entry.sentAt ?? entry.created)}
  </>;
}

// What heads an entry: who it is from and to, and when
function Heading({ entry }: { entry: TimelineEntry }) {
  if (entry.internal) {
    return <>
      <LockOutlined sx={{ fontSize: "0.85rem", verticalAlign: "-0.15em", mr: 0.5 }} />
      <Box component="span" sx={{ fontWeight: "fontWeightBold" }}>Reviewers only</Box>
      {" · "}<PersonName user={entry.author} />{" · "}{shortDate(entry.created)}
    </>;
  }
  if (entry.side === "team") {
    return <>
      <Box component="span" sx={{ fontWeight: "fontWeightBold" }}>Study team</Box>
      {" · "}{entry.held ? "not sent yet" : shortDate(entry.sentAt ?? entry.created)}
      {isTeamStatus(entry.status) && <StatusChip status={entry.status} />}
    </>;
  }
  return <>
    <Box component="span" sx={{ fontWeight: "fontWeightBold", color: "issue.main" }}>
      {entry.first ? "Sent to the study team" : "To the study team"}
    </Box>
    {!entry.first && <>{" · "}<PersonName user={entry.author} /></>}
    {" · "}{entry.held ? "goes with your next round" : <>
      {entry.round ? `round ${String(entry.round)}, ` : ""}{shortDate(entry.sentAt ?? entry.created)}
    </>}
  </>;
}

export default function Timeline({ entries, current, onEdit, onRemove, reader = "reviewers" }: {
  entries: TimelineEntry[];
  // Who reads it: the reviewers, or the study team, to whom it is told from their side
  reader?: "reviewers" | "team";
  // The point's words as they stand, shown above: the point as sent says only that it went, unless it read otherwise
  current?: string;
  // Changing or taking back one of the reader's own entries not sent to the team, by its path
  onEdit?: (path: string, text: string) => Promise<void>;
  onRemove?: (path: string) => Promise<void>;
}) {
  const [ editing, setEditing ] = useState<string>();
  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      {entries.map(entry => {
        // Only what stayed with the reviewers, or was not sent yet, is the reader's to change
        const changeable = entry.mine && !entry.first && (entry.internal || entry.held === true);
        return (
          <Box key={entry.path} sx={theme => ({ borderRadius: 1, px: 1, py: 0.75,
            ...entry.internal ? { bgcolor: theme.alpha(theme.palette.warning.main, 0.1) }
              : { borderInlineStart: 3, borderColor: entry.side === "team" ? "primary.main" : "issue.main",
                bgcolor: entry.side === "team" ? theme.alpha(theme.palette.primary.main, 0.04) : "transparent" },
            ...entry.held ? { borderStyle: "dashed" } : {} })}>
            <Stack direction="row" sx={{ alignItems: "center", minHeight: 24 }}>
              <Typography variant="caption" component="div" sx={{ color: "text.secondary", flex: 1 }}>
                {reader === "team" ? <TeamHeading entry={entry} /> : <Heading entry={entry} />}
              </Typography>
              {changeable && onEdit && editing !== entry.path && (
                <Tooltip title="Change">
                  <IconButton size="small" aria-label="Change it" onClick={() => setEditing(entry.path)}>
                    <EditOutlined fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
              {changeable && onRemove && (
                <RemoveButton what={entry.internal ? "reply" : "follow-up"} text={entry.text}
                  onRemove={() => onRemove(entry.path)} sx={{ mr: -0.75 }} />
              )}
            </Stack>
            {entry.first && entry.text === current ? null : editing === entry.path && onEdit ? (
              <Composer kinds={[]} initialText={entry.text} saveLabel="Save" onCancel={() => setEditing(undefined)}
                onSave={async (_kind, text) => {
                  await onEdit(entry.path, text);
                  setEditing(undefined);
                }} />
            ) : (
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{entry.text}</Typography>
            )}
          </Box>
        );
      })}
    </Stack>
  );
}
