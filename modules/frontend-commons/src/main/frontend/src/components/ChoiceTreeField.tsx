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

// A field holding one of many described choices, such as the type of a workflow step.

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import ArrowDropDown from "@mui/icons-material/ArrowDropDown";
import { Box, IconButton, InputAdornment, TextField } from "@mui/material";

import ChoiceTree from "./ChoiceTree";

import type { DescribedChoice } from "./ChoiceTree";

export interface ChoiceTreeFieldProps {
  label: string;
  choices: readonly DescribedChoice[];
  /** The value held now, one of the choices. */
  value: string;
  onPick: (value: string) => void;
}

// The keys that open a select
const OPENING_KEYS = [ "ArrowDown", "ArrowUp", "Enter", " " ];

/**
 * Shows the choice held, with its icon. Opened, it becomes a search over the choices, listed under headings below
 * it. Picking a choice, Escape and the close arrow close it and leave the focus on it; leaving it closes it as well.
 */
export default function ChoiceTreeField({
  label,
  choices,
  value,
  onPick,
}: ChoiceTreeFieldProps) {
  const [ open, setOpen ] = useState(false);
  // Whether the closed field takes the focus back
  const [ refocus, setRefocus ] = useState(false);
  const closed = useRef<HTMLInputElement>(null);
  const held = choices.find(choice => choice.value === value);
  const icon = held?.icon;

  const closeHere = () => {
    setOpen(false);
    setRefocus(true);
  };
  const closeAway = () => {
    setOpen(false);
    setRefocus(false);
  };

  useEffect(() => {
    if (!open && refocus) {
      closed.current?.focus();
    }
  }, [ open, refocus ]);

  if (open) {
    return (
      <Box onBlur={closeAway}>
        <ChoiceTree
          label={label}
          placeholder={held?.label}
          choices={choices}
          current={value}
          field={{ label, icon }}
          onPick={picked => {
            closeHere();
            onPick(picked);
          }}
          onClose={closeHere}
        />
      </Box>
    );
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (OPENING_KEYS.includes(event.key)) {
      event.preventDefault();
      setOpen(true);
    }
  };

  return (
    <TextField
      fullWidth
      label={label}
      value={held?.label ?? ""}
      inputRef={closed}
      onClick={() => setOpen(true)}
      onKeyDown={onKeyDown}
      slotProps={{
        input: {
          readOnly: true,
          startAdornment: icon && <InputAdornment position="start">{icon}</InputAdornment>,
          endAdornment: (
            <InputAdornment position="end">
              <IconButton edge="end" tabIndex={-1} aria-hidden>
                <ArrowDropDown />
              </IconButton>
            </InputAdornment>
          ),
        },
        htmlInput: { role: "combobox", "aria-haspopup": "tree", "aria-expanded": false, sx: { cursor: "pointer" } },
      }}
      sx={{ "& .MuiOutlinedInput-root": { cursor: "pointer" } }}
    />
  );
}
