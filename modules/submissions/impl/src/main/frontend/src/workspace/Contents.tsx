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
import ChevronRightIcon from "@mui/icons-material/ChevronRightOutlined";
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
} from "@mui/material";

import { isDocumentRequirement, isFormRequirement } from "../submissionForm";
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
  if (!lacking && !(document && (running || read)) && unconfirmed === 0) {
    return null;
  }
  return (
    <Stack component="span" direction="row" sx={{ flexWrap: "wrap", columnGap: 1, mt: 0.5, typography: "caption" }}>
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

// Each entry is a link: its name in the link colour, a tint under the pointer, an arrow at its end. The part
// shown is white, as a tab of the page beside it, with a bar down its side.
function getEntryStyle(theme: Theme) {
  return {
    alignItems: "flex-start",
    py: 1,
    borderInlineStart: "3px solid transparent",
    boxShadow: `inset 0 -1px 0 ${(theme.vars ?? theme).palette.divider}`,
    "& .part-name": { color: "primary.main", fontWeight: "fontWeightMedium" },
    "&:hover": { bgcolor: theme.alpha((theme.vars ?? theme).palette.background.paper, 0.5) },
    "& .part-go": { opacity: 0, transition: theme.transitions.create("opacity") },
    "&:hover .part-go, &:focus-visible .part-go": { opacity: 1 },
    "&&.Mui-selected, &&.Mui-selected:hover": { bgcolor: "background.paper", borderColor: "primary.main" },
    "&.Mui-selected .part-name": { fontWeight: "fontWeightBold" },
    "&.Mui-disabled": { opacity: 1 },
  };
}

// A section of a form, indented under it. While one of its form's sections is shown, the bar runs down them all.
function getSectionStyle(inShownForm: boolean) {
  return (theme: Theme) => ({
    ...getEntryStyle(theme),
    pl: `${16 + ICON_ROOM}px`,
    py: 0.75,
    ...inShownForm && { borderColor: "primary.main" },
    "& .part-name": { color: "primary.main", fontWeight: "fontWeightRegular" },
    "&.Mui-selected .part-name": { fontWeight: "fontWeightMedium" },
  });
}

// What a part is: a form a clipboard, a document a page
function PartIcon({ part }: { part: Part }) {
  const Icon = isFormRequirement(part.requirement) ? AssignmentIcon : InsertDriveFileIcon;
  return <Icon aria-hidden sx={{ fontSize: "1rem", color: "text.secondary" }} />;
}

// Where an entry leads, shown under the pointer
function GoArrow({ hidden }: { hidden: boolean }) {
  return (
    <ChevronRightIcon
      className="part-go"
      fontSize="small"
      sx={{ color: "primary.main", ml: 1, flexShrink: 0, alignSelf: "center", visibility: hidden ? "hidden" : undefined }}
    />
  );
}

// The parts of a submission as a list. A form with sections is an entry of its own, going to its first
// section with something left to do, and its sections are indented under it.
export function ContentsList({ parts, onGo, ...state }: ContentsProps) {
  const { current, running, editable } = state;
  const goToForm = (form: string) => {
    const sections = parts.filter(part => part.form === form);
    const next = (editable ? sections.find(isIncomplete) : undefined) ?? sections.at(0);
    if (next) {
      onGo(next);
    }
  };
  return (
    <List
      dense
      disablePadding
      aria-label="Parts of the submission"
      aria-disabled={running || undefined}
      sx={running ? { opacity: 0.5 } : undefined}
    >
      {parts.map((part, index) => {
        const { form } = part;
        const shown = part === current;
        const inShownForm = form !== undefined && current.form === form;
        return (
          <Fragment key={part.name}>
            {form !== undefined && parts[index - 1]?.form !== form && (
              <ListItem disablePadding>
                <ListItemButton
                  component="button"
                  disabled={running}
                  onClick={() => goToForm(form)}
                  sx={getEntryStyle}
                >
                  <ListItemIcon sx={{ minWidth: ICON_ROOM, mt: 0.5 }}>
                    <AssignmentIcon aria-hidden sx={{ fontSize: "1rem", color: "text.secondary" }} />
                  </ListItemIcon>
                  <ListItemText
                    primary={<span className="part-name">{form}</span>}
                    slotProps={{ primary: { variant: "body2" } }}
                    sx={{ my: 0.25 }}
                  />
                  <GoArrow hidden={inShownForm} />
                </ListItemButton>
              </ListItem>
            )}
            <ListItem disablePadding>
              <ListItemButton
                component="button"
                selected={shown}
                aria-current={shown ? "step" : undefined}
                disabled={running}
                onClick={() => onGo(part)}
                sx={form === undefined ? getEntryStyle : getSectionStyle(inShownForm)}
              >
                {form === undefined && (
                  <ListItemIcon sx={{ minWidth: ICON_ROOM, mt: 0.5 }}>
                    <PartIcon part={part} />
                  </ListItemIcon>
                )}
                <ListItemText
                  primary={<span className="part-name">{part.label}</span>}
                  secondary={(
                    <>
                      {shown && form === undefined && part.description}
                      <Facts part={part} {...state} />
                    </>
                  )}
                  slotProps={{ primary: { variant: "body2" }, secondary: { variant: "caption", component: "div" } }}
                  sx={{ my: form === undefined ? 0.25 : 0 }}
                />
                {form === undefined && <GoArrow hidden={shown} />}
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
