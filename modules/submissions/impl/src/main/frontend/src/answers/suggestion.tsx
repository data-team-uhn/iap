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

// PRETOTYPE. What the AI read for a question, shown in its input until the team confirms it or changes it: tinted, its
// frame dashed in the assistant's colour, as something not the team's yet, and called an AI suggestion in words on the
// input itself; a click on it chooses the AI's note, which says where the AI read it.

import { type MouseEvent, type ReactNode } from "react";

import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import { Box, Button, InputAdornment, type SxProps, type Theme } from "@mui/material";

import type { AnswerSuggestion } from "../answerComponents";

// The suggestion still to confirm, none once the team has typed or saved an answer
export const pendingSuggestion = (suggestion: AnswerSuggestion | undefined, values: string[]) =>
  suggestion && values.length === 0 ? suggestion : undefined;

// How strong the dashes framing a suggestion are, enough to see, not to shout
const DASHES = 0.45;

// A text field holding a suggestion: its frame dashed whatever state it is in, and its label in the assistant's colour;
// white while typed in, as any field being written in
export const suggestedFieldSx: SxProps<Theme> = theme => ({
  "& .MuiOutlinedInput-root": { bgcolor: theme.alpha(theme.palette.assistant.light, 0.1) },
  "& .MuiOutlinedInput-root.Mui-focused": { bgcolor: "background.paper" },
  "& .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline, & .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline":
    { borderStyle: "dashed", borderColor: theme.alpha(theme.palette.assistant.main, DASHES) },
  "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline":
    { borderStyle: "dashed", borderWidth: 1, borderColor: "assistant.main" },
  "& .MuiInputLabel-root, & .MuiInputLabel-root.Mui-focused": { color: "assistant.main" },
});

// An option the AI picked, not picked for the team
export const suggestedOptionSx: SxProps<Theme> = theme => ({
  pr: 1, borderRadius: 1, outline: `1px dashed ${theme.alpha(theme.palette.assistant.main, DASHES)}`,
  outlineOffset: -1, bgcolor: theme.alpha(theme.palette.assistant.light, 0.1),
});

// A click on an option the AI picked, anywhere in its frame but its button, chooses the AI's note, as a click on any
// suggestion does; only its button picks it
export const suggestedOptionClick = (suggestion: AnswerSuggestion) => (event: MouseEvent) => {
  if (!(event.target instanceof HTMLInputElement)) {
    event.preventDefault();
  }
  suggestion.onShow();
};

// "AI suggestion", with the AI's sparkle, as the label of a field holding one
export function SuggestionLabel() {
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
      <AutoAwesomeOutlined sx={{ fontSize: "1rem" }} />
      AI suggestion
    </Box>
  );
}

// The end of a text field: Confirm while it holds a suggestion, then how the save of the answer stands, in the same
// place, so that nothing moves
export function fieldEnd(suggestion: AnswerSuggestion | undefined, status: ReactNode, multiline = false) {
  const content = suggestion
    ? <Button size="small" variant="contained" onClick={suggestion.onConfirm}>Confirm</Button>
    : status;
  return content ? {
    endAdornment: (
      <InputAdornment position="end" sx={multiline ? { alignSelf: "flex-end", mb: 1 } : undefined}>
        {content}
      </InputAdornment>
    ),
  } : undefined;
}

// An option's label, said to be the AI's pick; on the first of the options picked, confirming them all
export function SuggestedLabel({ label, suggestion, confirm }: {
  label: string;
  suggestion: AnswerSuggestion;
  confirm: boolean;
}) {
  return (
    <>
      {label}
      <Box component="span" sx={{ ml: 0.75, whiteSpace: "nowrap", color: "assistant.main", typography: "caption" }}>
        <AutoAwesomeOutlined sx={{ fontSize: "0.9rem", verticalAlign: "text-bottom", mr: 0.25 }} />
        AI suggestion
      </Box>
      {confirm && (
        <Button size="small" variant="contained" sx={{ ml: 1, py: 0, minHeight: 0 }}
          onClick={event => {
            event.preventDefault();
            suggestion.onConfirm();
          }}>
          {suggestion.values.length > 1 ? "Confirm all" : "Confirm"}
        </Button>
      )}
    </>
  );
}
