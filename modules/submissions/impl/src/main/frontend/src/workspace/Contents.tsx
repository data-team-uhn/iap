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

import { Fragment, type ReactNode } from "react";

import AssignmentIcon from "@mui/icons-material/AssignmentOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFileOutlined";
import {
  Box,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  type Theme,
  Typography,
} from "@mui/material";

import { isDocumentRequirement } from "../submissionForm";
import { type Part, getUnconfirmed, isIncomplete, isMissingDocument } from "./parts";

// The room an icon takes, which the sections of a form are indented by
const ICON_ROOM = 26;

interface ContentsProps {
  parts: Part[];
  current: Part;
  // The names of the parts the submitter has been to and left, which are the ones to warn about
  left: ReadonlySet<string>;
  editable: boolean;
  // Set while the documents are read, which the parts wait for
  running: boolean;
  // Whether the documents were read
  read: boolean;
  onGo: (part: Part) => void;
}

const TONES = { quiet: "text.secondary", warning: "warning.main", assistant: "assistant.main" } as const;

// One thing a part says under its name
function Fact({ icon, tone, children }: { icon?: ReactNode; tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, color: TONES[tone] }}>
      {icon}
      {children}
    </Box>
  );
}

const SPARKLE = <AutoAwesomeIcon sx={{ fontSize: "0.9rem" }} />;

// What a part still needs, or what the AI did with it. What is missing is a warning only once the submitter
// left the part without it. Before, it is only said.
function Facts({ part, current, left, editable, running, read }: Omit<ContentsProps, "parts" | "onGo"> & { part: Part }) {
  if (!editable) {
    return null;
  }
  const document = isDocumentRequirement(part.requirement);
  const lacking = isIncomplete(part);
  const warn = lacking && left.has(part.name) && part !== current;
  const unconfirmed = getUnconfirmed(part).length;
  const missing = isMissingDocument(part);
  return (
    <Stack component="span" direction="row" sx={{ flexWrap: "wrap", columnGap: 1, typography: "caption" }}>
      {lacking && (warn
        ? (
          <Fact tone="warning" icon={<ErrorOutlineIcon sx={{ fontSize: "0.9rem" }} />}>
            {missing ? "Not uploaded yet" : "Still to answer"}
          </Fact>
        )
        : <Fact tone="quiet">{missing ? "To upload" : "To answer"}</Fact>)}
      {document && running && <Fact tone="assistant" icon={SPARKLE}>AI reading…</Fact>}
      {document && read && <Fact tone="assistant" icon={SPARKLE}>Read by AI</Fact>}
      {unconfirmed > 0 && <Fact tone="assistant" icon={SPARKLE}>{`${unconfirmed} to confirm`}</Fact>}
    </Stack>
  );
}

// The part shown is white, as a tab of the page beside it
function getEntryStyle(theme: Theme) {
  return {
    alignItems: "flex-start",
    py: 1,
    borderInlineStart: "3px solid transparent",
    boxShadow: `inset 0 -1px 0 ${(theme.vars ?? theme).palette.divider}`,
    "& .part-name": { color: "primary.main", fontWeight: "fontWeightMedium" },
    "&:hover": { bgcolor: theme.alpha((theme.vars ?? theme).palette.background.paper, 0.5) },
    "&&.Mui-selected, &&.Mui-selected:hover": { bgcolor: "background.paper", borderColor: "primary.main" },
    "&.Mui-selected .part-name": { fontWeight: "fontWeightBold" },
  };
}

// The parts of a submission as a list, the sections of a form under the form's name
export function ContentsList({ parts, onGo, ...state }: ContentsProps) {
  const { current, running } = state;
  return (
    <List
      dense
      disablePadding
      aria-label="Parts of the submission"
      aria-disabled={running || undefined}
      sx={running ? { opacity: 0.5 } : undefined}
    >
      {parts.map((part, index) => {
        const section = part.form !== undefined;
        return (
          <Fragment key={part.name}>
            {section && parts[index - 1]?.form !== part.form && (
              <Stack component="li" direction="row" sx={{ alignItems: "center", px: 2, pt: 1.5, pb: 0.5 }}>
                <AssignmentIcon sx={{ fontSize: "1rem", color: "text.secondary", width: ICON_ROOM, ml: "-2px" }} />
                <Typography variant="subtitle2" component="span">{part.form}</Typography>
              </Stack>
            )}
            <ListItem disablePadding>
              <ListItemButton
                component="button"
                selected={part === current}
                aria-current={part === current ? "step" : undefined}
                disabled={running}
                onClick={() => onGo(part)}
                sx={[ getEntryStyle, { "&.Mui-disabled": { opacity: 1 }, ...section && { pl: `${16 + ICON_ROOM}px` } } ]}
              >
                {!section && (
                  <ListItemIcon sx={{ minWidth: ICON_ROOM, mt: 0.5 }}>
                    <InsertDriveFileIcon sx={{ fontSize: "1rem" }} />
                  </ListItemIcon>
                )}
                <ListItemText
                  primary={<span className="part-name">{part.label}</span>}
                  secondary={<Facts part={part} {...state} />}
                  slotProps={{ primary: { variant: "body2" }, secondary: { component: "div" } }}
                  sx={{ my: 0.25 }}
                />
              </ListItemButton>
            </ListItem>
          </Fragment>
        );
      })}
    </List>
  );
}

// The same parts to choose from on a phone, where a list would push the part itself off the screen
export function ContentsSelect({ parts, current, running, onGo }: Pick<
  ContentsProps, "parts" | "current" | "running" | "onGo">) {
  return (
    <TextField
      select
      fullWidth
      size="small"
      label="Part of the submission"
      disabled={running}
      value={current.name}
      onChange={event => {
        const chosen = parts.find(part => part.name === event.target.value);
        if (chosen) {
          onGo(chosen);
        }
      }}
    >
      {parts.map(part => (
        <MenuItem key={part.name} value={part.name} sx={part.form === undefined ? undefined : { pl: 4 }}>
          {part.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
