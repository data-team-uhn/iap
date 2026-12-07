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

// PRETOTYPE. What the AI read in the protocol for the study team's answers, as the team reads it, drawn as the
// reviewers see the same notes: the reviewers' note card, headed by what it is, the AI's sparkle and its name in words.

import ArticleOutlined from "@mui/icons-material/ArticleOutlined";
import { Box, ButtonBase, Link, Typography } from "@mui/material";

import {
  getPassageCardStyle,
  getPassageHover,
  getPassageLayerStyle,
  getSelectedOutline,
} from "@iap/documents-pdf-viewer/passageStyles";

import { answerText } from "./review/FormReview";
import NoteCard, { NoteHeading } from "./review/NoteCard";
import { kindInfo, type ReviewNote } from "./review/reviewData";

import type { FormQuestion } from "./submissionForm";

// The note's details, as the reviewers' card has them: away from the question, as beside a document, the question,
// leading to it in the form, and the team's answer; then what the protocol suggests where it differs or the AI found a
// mismatch, and why the AI read it so. Beside the form, which shows the question and the answer, neither
export function AiNoteDetails({ note, question, onShowQuestion, inForm = false }: {
  note: ReviewNote;
  question?: FormQuestion;
  onShowQuestion?: () => void;
  inForm?: boolean;
}) {
  const away = inForm ? undefined : question;
  return (
    <NoteCard note={note} headed question={away?.text} onShowAnswer={away && onShowQuestion}
      formAnswer={question && answerText(question, question.value)}
      answerLabel={question && note.extracted !== undefined
        ? answerText(question, note.extracted.split(";").map(one => one.trim())) : undefined} />
  );
}

// One note listed away from the document it quotes, as the reviewers list them beside a form: headed by what it is,
// then the passage, leading to it in the protocol, then the details
export function AiNoteCard({ note, question, selected = false, onSelect, onShowQuestion, onShowPassage,
  inForm = false }: {
  note: ReviewNote;
  question?: FormQuestion;
  // Listed beside the form, which shows the question it is about
  inForm?: boolean;
  // Whether it is the note chosen, outlined as the answer it is about is; choosing it by its heading
  selected?: boolean;
  onSelect?: () => void;
  onShowQuestion?: () => void;
  onShowPassage?: () => void;
}) {
  const mark = kindInfo(note.kind).mark;
  return (
    <Box data-note={note.id} sx={theme => ({ ...getPassageCardStyle(theme, mark, selected ? 0.5 : 0.25),
      overflow: "hidden", outline: selected ? "2px solid" : "none", outlineColor: getSelectedOutline(theme, mark),
      outlineOffset: "-2px" })}>
      <ButtonBase onClick={onSelect} aria-current={selected ? "true" : undefined}
        aria-label={question ? `Select the note about: ${question.text}` : undefined}
        sx={theme => ({ display: "block", width: "100%", px: 1.5, py: 1, textAlign: "start",
          ...getPassageLayerStyle(theme, mark),
          "@media (hover: hover)": { "&:hover": { bgcolor: getPassageHover(theme, mark) } },
          "&.Mui-focusVisible": { bgcolor: getPassageHover(theme, mark) } })}>
        <NoteHeading note={note} />
        {note.passage && (
          <Typography variant="body2" component="span" sx={{ display: "block", mt: 0.5 }}>
            “{note.passage.quote}”
          </Typography>
        )}
      </ButtonBase>
      {note.passage && onShowPassage && (
        <Link component="button" variant="caption" underline="hover" onClick={onShowPassage}
          sx={{ display: "flex", alignItems: "center", gap: 0.5, px: 1.5, mt: 0.5, color: "text.secondary",
            textAlign: "start" }}>
          <ArticleOutlined sx={{ fontSize: "1rem" }} />
          In the protocol{note.passage.page ? `, page ${note.passage.page}` : ""}
        </Link>
      )}
      <Box sx={{ px: 1.5, pt: 1, pb: 1 }}>
        <AiNoteDetails note={note} question={question} onShowQuestion={onShowQuestion} inForm={inForm} />
      </Box>
    </Box>
  );
}
