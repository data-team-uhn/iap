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
  markOf: (question: string) => { kind: MarkKind; selected: boolean } | undefined;
  select: (question: string) => void;
  // PRETOTYPE: what is listed under an answer, such as its notes beside the letter, as the reviewers' form lists them
  notesUnder?: (question: string) => ReactNode;
}

export const AnswerMarksContext = createContext<AnswerMarks | undefined>(undefined);

export function MarkedAnswer({ question, children }: { question: string; children: ReactNode }) {
  const marks = useContext(AnswerMarksContext);
  const mark = marks?.markOf(question);
  const under = marks?.notesUnder?.(question);
  if (!marks || !mark) {
    return <>{children}{under}</>;
  }
  return (
    <>
      <Box role="presentation" onClick={() => marks.select(question)}
        sx={theme => ({ mx: -0.5, px: 0.5, borderRadius: 0.5, cursor: "pointer",
          bgcolor: getPassageTint(theme, mark.kind, 0.2), outline: mark.selected ? "2px solid" : "none",
          outlineColor: mark.selected ? getSelectedOutline(theme, mark.kind) : undefined })}>
        {children}
      </Box>
      {under}
    </>
  );
}
