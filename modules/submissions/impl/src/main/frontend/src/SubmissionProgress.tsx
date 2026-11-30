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
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import { Box, Chip, LinearProgress, Link, Stack, Typography, useTheme } from "@mui/material";

import { chipStyle } from "@iap/frontend-commons/chipStyle";
import { type SerializedNode, childrenOfType } from "@iap/frontend-commons/serializedNode";

import {
  progressOf,
  reviewsOf,
  STAGE_NAMES,
  studyOf,
  type ProgressApproval,
  type ProgressRow,
  type Stage,
} from "./progressModel";
import { type ApprovalRequirement } from "./submissionForm";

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

// One group's line: its name, its stage, what happened when, and the letter it sent, unfolded under the line
function Row({ row }: { row: ProgressRow }) {
  const [ open, setOpen ] = useState(false);
  return (
    <>
      <Typography sx={{ fontWeight: "fontWeightMedium" }}>{row.label}</Typography>
      <StageChip stage={row.stage} />
      <Typography variant="body2" sx={{ color: "text.secondary" }}>{row.detail}</Typography>
      <Box>
        {row.letter && (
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
    </>
  );
}

// PRETOTYPE. Where a sent study stands with each group whose approval it needs: a bar of the groups done, the
// review clock, and a line per group.
export default function SubmissionProgress({ submission, approvals, compact = false }: {
  submission: SerializedNode;
  approvals: ApprovalRequirement[];
  // Stacked line by line, as on a phone, where it has a narrow column of its own beside the page
  compact?: boolean;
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
  const { rows, done, clock } = progressOf(groups, reviewsOf(submission), studyOf(submission, groups));

  return (
    <Stack sx={{ gap: 2 }}>
      <Box>
        <Stack direction="row" sx={{ alignItems: "baseline", gap: 1 }}>
          {clock && <Typography variant="body2">{clock}</Typography>}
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
            <Row row={row} />
          </Fragment>
        ))}
      </Box>
    </Stack>
  );
}
