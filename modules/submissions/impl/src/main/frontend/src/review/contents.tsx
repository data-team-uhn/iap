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

// PRETOTYPE. A submission's contents as both the reviewers and the study team list them: the forms read as one, the
// Submission form, its forms indented under it, then each document, the submission package kept apart; what each
// entry says under its name is the screen's own. And the form being read as the Submission form scrolls.

import { useEffect, useRef, useState, type ReactNode } from "react";

import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import ChevronRightOutlined from "@mui/icons-material/ChevronRightOutlined";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import {
  Box, List, ListItemButton, ListItemIcon, ListItemText, MenuItem, Stack, TextField, Tooltip, type Theme,
} from "@mui/material";
import { type SystemStyleObject } from "@mui/system";

import { type FormRequirement, type Requirement, isFormRequirement, SECTION } from "../submissionForm";
import { contentsEntrySx } from "./workspace";

// The submission's forms read as one, in the contents and on the page
export const SUBMISSION_FORM = "submission-form";
export const SUBMISSION_FORM_LABEL = "Submission form";
// The submission as one PDF, every part of it, which the contents tell apart from the other documents
export const PACKAGE = "package";
// The room a part's icon takes before its name in the contents, which the Submission form's forms are indented by
export const ICON_ROOM = 26;

// What a part is, by an icon quieter than its name: the Submission form a clipboard, a document a page, the package
// a box
export function PartIcon({ requirement, sx }: { requirement: Requirement; sx?: SystemStyleObject<Theme> }) {
  const Icon = requirement.name === SUBMISSION_FORM ? AssignmentOutlined
    : requirement.name === PACKAGE ? Inventory2Outlined : InsertDriveFileOutlined;
  return <Icon aria-hidden sx={{ color: "text.secondary", ...sx }} />;
}

// The parts as the contents list them: the forms given read as one, the Submission form, where the first of them is,
// each a section of it; the documents each apart
export function withSubmissionForm(parts: Requirement[], forms: FormRequirement[]): Requirement[] {
  const first = parts.findIndex(isFormRequirement);
  const whole: FormRequirement | undefined = forms.length > 0 ? { ...forms[0], name: SUBMISSION_FORM,
    label: SUBMISSION_FORM_LABEL, description: undefined,
    items: forms.map(one => ({ name: one.name, type: SECTION, label: one.label, items: one.items })) } : undefined;
  return parts.flatMap((one, index) => isFormRequirement(one) ? index === first && whole ? [ whole ] : [] : [ one ]);
}

// A part's title; the Submission form's says the form being read after it, quieter, easing in as it changes, the
// form's own heading having scrolled away
export function PartTitle({ requirement, reading }: { requirement: Requirement; reading?: Requirement }) {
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
}

// As the Submission form scrolls, the form being read: the one whose start the reader last passed, or the last at the
// end. Its forms say which they are by `data-form-part`, in what scrolls them, marked `data-form-scroller`, or the
// window. Held where it was put, as going to a form puts it, until the reader scrolls themselves
export function useFormPart(watch: unknown[]): { formPart?: string; setFormPart: (part?: string) => void;
  hold: () => void; } {
  const [ formPart, setFormPart ] = useState<string>();
  const held = useRef(false);
  const key = JSON.stringify(watch);
  useEffect(() => {
    let ticking = 0;
    const spy = () => {
      ticking = 0;
      const parts = Array.from(document.querySelectorAll<HTMLElement>("[data-form-part]"));
      if (parts.length === 0 || held.current) {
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
      held.current = false;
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
  }, [ key ]);
  return { formPart, setFormPart, hold: () => {
    held.current = true;
  } };
}

export interface ContentsProps {
  entries: Requirement[];
  // The Submission form's forms, listed under it
  forms: FormRequirement[];
  // The part being read: the Submission form, read whole, or, read one by one, one of its forms; or a document
  current?: string;
  // Whether an entry is open, as both of two parts are, side by side
  open?: (name: string) => boolean;
  // Read whole, the form scrolled to
  readPart?: string;
  onGo: (name: string) => void;
  // What an entry says under its name, after its description while read; none for the Submission form, whose forms
  // say it
  facts?: (requirement: Requirement) => ReactNode;
  // At the end of its row, such as how many times it has what is searched for
  end?: (requirement: Requirement) => ReactNode;
  // Over the entry, shown under the pointer, such as a way to open it beside the one read
  action?: (requirement: Requirement) => ReactNode;
  // Greyed out, as one without what is searched for
  dimmed?: (requirement: Requirement) => boolean;
  // The entry being read, for the list to keep it in view
  currentRef?: (element: HTMLElement | null) => void;
  label?: string;
}

// The entries as a list: each its icon, its name, its description while read, and what the screen says of it; the
// Submission form's forms indented under it, its stripe running down them while it is read, the form read white as a
// tab of the page
export function ContentsList({ entries, forms, current, open = name => name === current, readPart, onGo, facts,
  end, action, dimmed = () => false, currentRef, label = "Requirements" }: ContentsProps) {
  const formNames = new Set(forms.map(one => one.name));
  const reading = current === SUBMISSION_FORM || formNames.has(current ?? "");
  const partRead = current === SUBMISSION_FORM ? readPart : current;
  return (
    <List dense disablePadding aria-label={label}>
      {entries.map(requirement => {
        const isWhole = requirement.name === SUBMISSION_FORM;
        const isCurrent = isWhole ? reading : requirement.name === current;
        return (
          <Box key={requirement.name} sx={{ position: "relative",
            "&:has(> .MuiListItemButton-root:hover) .entry-action, & .entry-action:hover, & .entry-action:focus-visible": {
              opacity: 1 } }}>
            <ListItemButton
              ref={isCurrent ? currentRef : undefined}
              selected={isWhole ? reading || open(requirement.name) : open(requirement.name)}
              onClick={() => onGo(requirement.name)}
              // While read, the Submission form stays on the contents' tint, its stripe running down its forms
              sx={isWhole ? theme => ({ ...contentsEntrySx(dimmed(requirement))(theme),
                "&&.Mui-selected": { bgcolor: "transparent" },
                "&&.Mui-selected:hover": { bgcolor: theme.alpha(theme.palette.background.paper, 0.5) } })
                : contentsEntrySx(dimmed(requirement))}
            >
              <ListItemIcon sx={{ minWidth: ICON_ROOM, mt: 0.5 }}>
                <PartIcon requirement={requirement} sx={{ fontSize: "1rem" }} />
              </ListItemIcon>
              <ListItemText
                primary={
                  // What a requirement asks for: under the one being read, on hover over the name of the others
                  <Tooltip placement="right" describeChild disableInteractive
                    title={isCurrent ? "" : requirement.description ?? ""}>
                    <span className="requirement-name">{requirement.label}</span>
                  </Tooltip>
                }
                secondary={<>
                  {isCurrent && requirement.description}
                  {!isWhole && facts?.(requirement)}
                </>}
                slotProps={{ primary: { variant: "body2" }, secondary: { variant: "caption", component: "div" } }}
                sx={{ my: 0.25 }}
              />
              <Stack direction="row" sx={{ alignItems: "center", ml: 1, flexShrink: 0 }}>
                {end?.(requirement)}
                {/* Where the entry leads, once the pointer is on it */}
                <ChevronRightOutlined className="requirement-go" fontSize="small"
                  sx={{ color: "primary.main", ml: 0.25, visibility: isCurrent ? "hidden" : undefined }} />
              </Stack>
            </ListItemButton>
            {action?.(requirement)}
            {isWhole && <Box>{forms.map(part => (
              <ListItemButton
                key={part.name} selected={reading && partRead === part.name} onClick={() => onGo(part.name)}
                // Indented under it, its stripe running on while it is read, the form read white as a tab of the page
                sx={theme => ({ ...contentsEntrySx(dimmed(part))(theme), pl: `${16 + ICON_ROOM}px`, py: 0.75,
                  ...reading ? { borderColor: "primary.main" } : {},
                  "&&.Mui-selected, &&.Mui-selected:hover": { bgcolor: "background.paper", borderColor: "primary.main" },
                  // Not bold, as the headings under a heading are not, but for the one read
                  "& .requirement-name": { color: "primary.main", fontWeight: "fontWeightRegular" },
                  "&.Mui-selected .requirement-name": { fontWeight: "fontWeightMedium" } })}
              >
                <ListItemText
                  primary={<span className="requirement-name">{part.label}</span>}
                  secondary={facts?.(part)}
                  slotProps={{ primary: { variant: "body2" }, secondary: { variant: "caption", component: "div" } }}
                  sx={{ my: 0 }}
                />
                {end?.(part)}
              </ListItemButton>
            ))}</Box>}
          </Box>
        );
      })}
    </List>
  );
}

// On a phone, the entries as a list to choose from, the Submission form's forms indented under it, each going to
// its place; each named as the screen says, such as with how many notes it has
export function ContentsSelect({ entries, forms, current, readPart, onGo, name = one => one.label }: {
  entries: Requirement[];
  forms: FormRequirement[];
  current?: string;
  readPart?: string;
  onGo: (name: string) => void;
  name?: (requirement: Requirement) => string;
}) {
  const formNames = new Set(forms.map(one => one.name));
  return (
    <TextField
      select fullWidth size="small" label="Requirement"
      value={current === SUBMISSION_FORM && formNames.has(readPart ?? "") ? readPart : current ?? ""}
      onChange={event => onGo(event.target.value)}
    >
      {entries.flatMap(requirement => [ requirement, ...requirement.name === SUBMISSION_FORM ? forms : [] ])
        .map(requirement => (
          <MenuItem key={requirement.name} value={requirement.name}
            sx={formNames.has(requirement.name) ? { pl: `${16 + ICON_ROOM}px` } : undefined}>
            {!formNames.has(requirement.name) && (
              <PartIcon requirement={requirement} sx={{ fontSize: "1rem", mr: `${ICON_ROOM - 16}px` }} />
            )}
            {name(requirement)}
          </MenuItem>
        ))}
    </TextField>
  );
}
