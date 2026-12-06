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

// PRETOTYPE. An answer the AI noted something about, marked as the reviewers' form marks it: tinted in the colour of
// its first note, outlined while one of its notes is selected; a click on it selects its notes in turn.

import { createContext, useContext, type ReactNode } from "react";

import { Box } from "@mui/material";

import type { MarkKind } from "@iap/documents-pdf-viewer/marksModel";
import { getPassageTint, getSelectedOutline } from "@iap/documents-pdf-viewer/passageStyles";


export interface AnswerMarks {
  // By the question's path, relative to the schema version or whole: the colour of its first note, whether one of its
  // notes is selected, and selecting the next
  // PRETOTYPE: `suggested` when the selected note is an AI suggestion, not the team's yet, outlined dashed as its input is
  markOf: (question: string) => { kind: MarkKind; selected: boolean; suggested?: boolean } | undefined;
  // PRETOTYPE: `stay` keeps a phone on the form, as when the input itself is clicked to change it
  select: (question: string, stay?: boolean) => void;
  // PRETOTYPE: what is listed under an answer, such as its notes beside the letter, as the reviewers' form lists them
  notesUnder?: (question: string) => ReactNode;
  // PRETOTYPE: what the AI read for a question the team has not answered yet, for them to confirm, as its values are
  // saved
  suggestionOf?: (question: string) => string[] | undefined;
}

export const AnswerMarksContext = createContext<AnswerMarks | undefined>(undefined);

export function MarkedAnswer({ question, children }: { question: string; children: ReactNode }) {
  const marks = useContext(AnswerMarksContext);
  const mark = marks?.markOf(question);
  const under = marks?.notesUnder?.(question);
  // The same box marked or not, for what it holds not to be made anew, and the field being typed in to keep the focus,
  // when a click on it selects its note and marks it
  return (
    <>
      {/* A suggestion selects its note itself, as a phone stays on the form for it */}
      <Box role="presentation" onClick={mark && (event => {
        if (!(event.target as HTMLElement).closest("[data-suggestion]")) {
          marks?.select(question);
        }
      })}
      // Room around what it holds, more under the help text, for the tint not to end at its last line
      sx={theme => (mark ? { mx: -0.5, px: 0.5, mt: -0.5, pt: 0.5, mb: -0.5, pb: 1.25, borderRadius: 0.5,
        cursor: "pointer", bgcolor: getPassageTint(theme, mark.kind, 0.2),
        // A suggestion's dashes lighter, as its input's are
        outline: mark.selected ? `2px ${mark.suggested ? "dashed" : "solid"}` : "none",
        outlineColor: mark.selected ? mark.suggested ? theme.alpha(getSelectedOutline(theme, mark.kind), 0.5)
          : getSelectedOutline(theme, mark.kind) : undefined } : {})}>
        {children}
      </Box>
      {under}
    </>
  );
}
