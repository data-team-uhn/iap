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

import { createContext } from "react";

import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import { Box, Button, Stack } from "@mui/material";

// How a page lists, beside the form, where each suggested answer came from. An answer then shows only that
// it is a suggestion, and picking it picks its note in that list.
export interface AnswerNotes {
  // The path of the question whose note is selected
  selected?: string;
  onSelect: (question: string) => void;
}

// Absent on a page with no such list, where each answer shows its own note beside it
export const AnswerNotesContext = createContext<AnswerNotes | undefined>(undefined);

// Says in the answer's own box that it is a suggestion, and confirms it as it stands
export function SuggestionToConfirm({ onConfirm }: { onConfirm: () => void }) {
  return (
    <Stack
      direction="row"
      data-tour="suggestion"
      sx={{ alignItems: "center", gap: 1, typography: "caption", color: "assistant.main", whiteSpace: "nowrap", mt: 1.5, mr: 1 }}
    >
      <AutoAwesomeIcon sx={{ fontSize: "1rem" }} />
      <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>AI suggestion</Box>
      <Button size="small" variant="contained" onClick={onConfirm} title="Saves this answer as it stands.">
        Confirm
      </Button>
    </Stack>
  );
}
