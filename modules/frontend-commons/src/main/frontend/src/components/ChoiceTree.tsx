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

// A searched list for picking one of many choices, such as the kind of step to add to a workflow.

import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import ArrowDropUp from "@mui/icons-material/ArrowDropUp";
import ChevronRightOutlined from "@mui/icons-material/ChevronRightOutlined";
import { Box, IconButton, InputAdornment, Paper, Popper, TextField, Tooltip, Typography } from "@mui/material";

import { keepInView } from "../scrollWithin";
import { TOUCH_TARGET } from "../touchTarget";

import type { Choice } from "../inputs/choices";

/** One choice of the list, shown as an icon, a label and a line of description. */
export interface DescribedChoice extends Choice {
  group: string;
  /** Cut to one line in the list, and shown whole in a tooltip. */
  description?: string;
  icon?: ReactNode;
}

/** How the search looks when it stands in for a field, such as the field of the value being changed. */
export interface FieldLook {
  label: string;
  /** Shown at the start of the field. */
  icon?: ReactNode;
}

export interface ChoiceTreeProps {
  /** Names the search field and the list, such as "Append after Review". */
  label: string;
  placeholder?: string;
  choices: readonly DescribedChoice[];
  /** The value held now. Its group starts open. */
  current?: string;
  onPick: (value: string) => void;
  /** Called on Escape, and on the close arrow of a field. */
  onClose: () => void;
  /** Draws the search as the open field, with the list hanging from its bottom edge in one border. */
  field?: FieldLook;
}

interface ChoiceGroup {
  name: string;
  choices: DescribedChoice[];
}

// A line the arrow keys stop at: a group's heading or a choice. The key is unique among them, and is the DOM id.
type Line = { key: string; group: string; choice?: never } | { key: string; group?: never; choice: DescribedChoice };

// The groups in name order, each with its choices in the order given.
function groupsOf(choices: readonly DescribedChoice[]): ChoiceGroup[] {
  return [ ...new Set(choices.map(choice => choice.group)) ]
    .sort((one, other) => one.localeCompare(other))
    .map(name => ({ name, choices: choices.filter(choice => choice.group === name) }));
}

const hasWords = (text: string, words: readonly string[]): boolean =>
  words.every(word => text.toLowerCase().includes(word));

// Whether every word is somewhere in the choice's label, description or group.
const matches = (choice: DescribedChoice, words: readonly string[]): boolean =>
  hasWords([ choice.label, choice.description, choice.group ].join(" "), words);

// The groups open before the user opens or closes any: the current choice's, or the only one there is.
function initiallyOpen(choices: readonly DescribedChoice[], current?: string): string[] {
  const groups = groupsOf(choices).map(group => group.name);
  return groups.length === 1 ? groups
    : choices.filter(choice => choice.value === current).map(choice => choice.group);
}

// The open field and its list are drawn as one box: the field loses its bottom corners, and the list its top border.
const FIELD_OPEN_STYLE = {
  "& .MuiOutlinedInput-root": { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
};
const FIELD_LIST_STYLE = {
  display: "flex",
  flexDirection: "column",
  maxHeight: "min(400px, 60vh)",
  pt: 1,
  border: 2,
  borderTop: 0,
  borderColor: "primary.main",
  borderTopLeftRadius: 0,
  borderTopRightRadius: 0,
} as const;

/**
 * A search field over choices listed under headings that open and close. A search shows every match, whether or not
 * its group is open. The arrow keys move through the list while the focus stays in the field, Enter picks a choice
 * or opens a heading, and Escape closes.
 */
export default function ChoiceTree({
  label,
  placeholder,
  choices,
  current,
  onPick,
  onClose,
  field,
}: ChoiceTreeProps) {
  const id = useId();
  const [ anchor, setAnchor ] = useState<HTMLDivElement | null>(null);
  const [ query, setQuery ] = useState("");
  const [ open, setOpen ] = useState(() => initiallyOpen(choices, current));
  const keys = useMemo(() => new Map(choices.map((choice, index) => [ choice.value, `${id}-choice-${index}` ])),
    [ choices, id ]);
  const [ reached, setReached ] = useState(() => current === undefined ? undefined : keys.get(current));
  const input = useRef<HTMLInputElement>(null);
  // State, so a list mounting later in a popper still brings the active line into view
  const [ list, setList ] = useState<HTMLUListElement | null>(null);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const groups = groupsOf(choices.filter(choice => matches(choice, words)));
  const isOpen = (group: string) => searching || open.includes(group);
  const groupKey = (index: number) => `${id}-group-${index}`;
  const choiceKey = (choice: DescribedChoice) => keys.get(choice.value) ?? "";

  // A search has nothing to open, so its headings are passed over
  const lines: Line[] = groups.flatMap((group, index) => [
    ...searching ? [] : [ { key: groupKey(index), group: group.name } ],
    ...isOpen(group.name) ? group.choices.map(choice => ({ key: choiceKey(choice), choice })) : [],
  ]);
  // Until the arrow keys are used, a search is on its first match by label, or else its first match
  const found = searching
    ? lines.find(line => line.choice && hasWords(line.choice.label, words)) ?? lines.at(0)
    : undefined;
  const active = lines.find(line => line.key === reached) ?? found;
  const activeKey = active?.key;

  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    const line = activeKey === undefined ? null : document.getElementById(`${activeKey}-line`);
    if (line && list) {
      keepInView(list, line);
    }
  }, [ activeKey, list ]);

  const toggle = (group: string) =>
    setOpen(open.includes(group) ? open.filter(name => name !== group) : [ ...open, group ]);

  const move = (step: 1 | -1) => {
    const from = lines.findIndex(line => line.key === activeKey);
    // With no active line, Down goes to the first one and Up to the last
    const to = from < 0 && step < 0 ? lines.length - 1 : from + step;
    setReached(lines.at(to % lines.length)?.key);
  };

  const activate = (line: Line) => {
    if (line.choice) {
      onPick(line.choice.value);
    } else {
      toggle(line.group);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Enter also ends the composition of a character, as in Japanese
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active) {
        activate(active);
      }
    } else if (event.key === "Escape") {
      // A dialog or popover around the list would close on it as well
      event.stopPropagation();
      onClose();
    }
  };

  const lineStyle = (key: string) => ({
    display: "flex",
    alignItems: "center",
    px: 2,
    cursor: "pointer",
    bgcolor: key === activeKey ? "action.focus" : undefined,
    "&:hover": { bgcolor: "action.hover" },
  });

  const search = (
    <TextField
      ref={setAnchor}
      fullWidth
      size={field ? "medium" : "small"}
      label={field?.label}
      value={query}
      placeholder={placeholder}
      inputRef={input}
      onChange={event => {
        setQuery(event.target.value);
        setReached(undefined);
      }}
      onKeyDown={onKeyDown}
      sx={field && FIELD_OPEN_STYLE}
      slotProps={{
        inputLabel: { shrink: true },
        input: field && {
          startAdornment: field.icon && <InputAdornment position="start">{field.icon}</InputAdornment>,
          endAdornment: (
            <InputAdornment position="end">
              <IconButton edge="end" aria-label="Close" onMouseDown={event => event.preventDefault()} onClick={onClose}>
                <ArrowDropUp />
              </IconButton>
            </InputAdornment>
          ),
        },
        htmlInput: {
          role: "combobox",
          autoComplete: "off",
          "aria-label": label,
          "aria-autocomplete": "list",
          "aria-haspopup": "tree",
          "aria-expanded": true,
          "aria-controls": `${id}-list`,
          "aria-activedescendant": activeKey,
        },
      }}
    />
  );

  const tree = (
    <>
      <Box
        component="ul"
        ref={setList}
        id={`${id}-list`}
        role="tree"
        aria-label={label}
        // A click in the list leaves the focus in the field
        onMouseDown={event => event.preventDefault()}
        sx={{ m: 0, p: 0, pb: 1, listStyle: "none", overflowY: "auto", minHeight: 0 }}
      >
        { groups.map((group, index) => {
          const key = groupKey(index);
          const expanded = isOpen(group.name);
          return (
            <li
              key={group.name}
              id={key}
              role="treeitem"
              aria-selected={false}
              aria-expanded={expanded}
              aria-labelledby={`${key}-label`}
            >
              <Box
                id={`${key}-line`}
                onClick={searching ? undefined : () => toggle(group.name)}
                sx={[
                  lineStyle(key),
                  { gap: 1, minHeight: 40, color: "text.secondary" },
                  searching && { cursor: "default", "&:hover": {} },
                ]}
              >
                <ChevronRightOutlined
                  fontSize="small"
                  sx={{ transform: expanded ? "rotate(90deg)" : "none", visibility: searching ? "hidden" : undefined }}
                />
                <Typography id={`${key}-label`} variant="subtitle2" component="span" sx={{ flexGrow: 1 }}>
                  {group.name}
                </Typography>
                <Typography variant="body2" component="span">{group.choices.length}</Typography>
              </Box>
              { expanded && (
                <Box component="ul" role="group" sx={{ m: 0, p: 0, listStyle: "none" }}>
                  { group.choices.map(choice => (
                    <ChoiceLine
                      key={choice.value}
                      id={choiceKey(choice)}
                      choice={choice}
                      selected={choice.value === current}
                      sx={lineStyle(choiceKey(choice))}
                      onPick={onPick}
                    />
                  ))}
                </Box>
              )}
            </li>
          );
        })}
      </Box>
      <Typography role="status" variant="body2" sx={{ px: 2, pb: groups.length === 0 ? 2 : 0, color: "text.secondary" }}>
        { groups.length === 0 && "Nothing matches." }
      </Typography>
    </>
  );

  if (!field) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <Box sx={{ px: 2, pb: 1 }}>{search}</Box>
        {tree}
      </Box>
    );
  }
  return (
    <>
      {search}
      <Popper open={anchor !== null} anchorEl={anchor} placement="bottom-start" sx={{ zIndex: "modal" }}>
        <Paper
          elevation={8}
          onMouseDown={event => event.preventDefault()}
          sx={[ FIELD_LIST_STYLE, { width: anchor?.offsetWidth } ]}
        >
          {tree}
        </Paper>
      </Popper>
    </>
  );
}

interface ChoiceLineProps {
  id: string;
  choice: DescribedChoice;
  selected: boolean;
  sx: object;
  onPick: (value: string) => void;
}

function ChoiceLine({
  id,
  choice,
  selected,
  sx,
  onPick,
}: ChoiceLineProps) {
  const {
    value,
    label,
    description,
    icon,
  } = choice;
  return (
    <li
      id={id}
      role="treeitem"
      aria-selected={selected}
      aria-labelledby={`${id}-label`}
      aria-describedby={description && `${id}-description`}
    >
      <Tooltip describeChild title={description ?? ""} placement="right" enterDelay={500} disableInteractive>
        <Box id={`${id}-line`} onClick={() => onPick(value)} sx={{ ...sx, gap: 1.5, pl: 4.5, py: 0.75, ...TOUCH_TARGET }}>
          { icon && <Box component="span" aria-hidden sx={{ display: "flex", flex: "none" }}>{icon}</Box> }
          <Box component="span" sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <Typography id={`${id}-label`} variant="body2" component="span" sx={{ fontWeight: selected ? 500 : undefined }}>
              {label}
            </Typography>
            { description && (
              <Typography
                id={`${id}-description`}
                variant="caption"
                component="span"
                noWrap
                sx={{ color: "text.secondary" }}
              >
                {description}
              </Typography>
            )}
          </Box>
        </Box>
      </Tooltip>
    </li>
  );
}
