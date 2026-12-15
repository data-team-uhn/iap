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

import ArticleIcon from "@mui/icons-material/ArticleOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import { Box, ButtonBase, Link, Paper, Stack, Typography } from "@mui/material";

import { getAssistantTint } from "../answers/answerFrame";
import { questionLabel } from "../answers/label";
import {
  type ProvenancePassage,
  type ProvenanceStatus,
  canOpen,
  isLowConfidence,
} from "../provenance";
import { type FormQuestion, describeValues } from "../submissionForm";
import { type Part, getPartQuestions, getSavedStatus, getUnconfirmed } from "./parts";

import type { DocumentReading } from "./useDocumentReading";

const HEADINGS: Record<ProvenanceStatus, string> = {
  suggested: "AI suggestion",
  accepted: "Matches your document",
  changed: "You answered differently",
};

// One value after its name, such as "Reasoning: …"
function Field({ label, children }: { label: string; children: string }) {
  return (
    <Typography variant="body2">
      <Box component="span" sx={{ typography: "caption", color: "text.secondary", mr: 0.75 }}>{label}:</Box>
      {children}
    </Typography>
  );
}

interface AiNoteProps {
  question: FormQuestion;
  selected: boolean;
  // Whether the question is on screen beside the note, so that the note need not repeat it
  besideQuestion: boolean;
  disabled: boolean;
  onSelect: () => void;
  onShowQuestion: () => void;
  onShowPassage: (passage: ProvenancePassage) => void;
  onRejectEvidence: (rejected: boolean) => void;
}

// What the AI read for one question: the passages it is based on, and why. The heading says where the answer
// stands against it.
function AiNote({
  question, selected, besideQuestion, disabled, onSelect, onShowQuestion, onShowPassage, onRejectEvidence,
}: AiNoteProps) {
  const { provenance } = question;
  const status = getSavedStatus(question);
  if (!provenance || !status) {
    return null;
  }
  const label = questionLabel(question);
  const settled = status !== "suggested";
  return (
    <Paper
      component="article"
      variant="outlined"
      aria-label={`AI note on: ${label}`}
      data-note={question.path}
      sx={{
        flexShrink: 0,
        overflow: "hidden",
        borderColor: selected ? "assistant.main" : getAssistantTint(60),
        outline: selected ? "1px solid" : "none",
        outlineColor: "assistant.main",
      }}
    >
      <ButtonBase
        onClick={onSelect}
        aria-pressed={selected}
        sx={{
          display: "flex",
          justifyContent: "flex-start",
          flexWrap: "wrap",
          columnGap: 0.75,
          width: "100%",
          px: 1.5,
          py: 0.75,
          typography: "caption",
          bgcolor: settled ? "action.hover" : getAssistantTint(25),
        }}
      >
        <AutoAwesomeIcon sx={{ fontSize: "0.9rem", color: "assistant.main" }} />
        <Box component="span" sx={{ fontWeight: "fontWeightBold", color: settled ? "text.secondary" : "assistant.main" }}>
          {HEADINGS[status]}
        </Box>
        {!settled && isLowConfidence(provenance) && (
          <Box component="span" sx={{ color: "warning.main" }}>· Low confidence</Box>
        )}
      </ButtonBase>
      <Stack sx={{ px: 1.5, py: 1, gap: 1, alignItems: "flex-start" }}>
        {!besideQuestion && (
          <Link component="button" type="button" variant="body2" onClick={onShowQuestion} sx={{ textAlign: "start" }}>
            {label}
          </Link>
        )}
        {(status === "changed" || !besideQuestion) && (
          <Field label={status === "changed" ? "The document says" : "Answer"}>
            {describeValues(question, provenance.suggested).join(", ")}
          </Field>
        )}
        {provenance.passages.map((passage, index) => (
          <Box key={`${index}-${passage.quote}`}>
            <Typography variant="body2">{`“${passage.quote}”`}</Typography>
            {canOpen(passage) && (
              <Link
                component="button"
                type="button"
                variant="caption"
                onClick={() => onShowPassage(passage)}
                sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.5, textAlign: "start" }}
              >
                <ArticleIcon sx={{ fontSize: "1rem" }} />
                {passage.cite === undefined ? "In the document" : `In the document, ${passage.cite}`}
              </Link>
            )}
          </Box>
        ))}
        {provenance.reasoning && <Field label="Reasoning">{provenance.reasoning}</Field>}
        {!disabled && provenance.passages.length > 0 && (provenance.evidenceRejected
          ? (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Thanks, noted.{" "}
              <Link component="button" type="button" variant="caption" onClick={() => onRejectEvidence(false)}>Undo</Link>
            </Typography>
          )
          : (
            <Link
              component="button"
              type="button"
              variant="caption"
              title="Tells us the reading quoted the wrong passage. Your answer is not changed."
              onClick={() => onRejectEvidence(true)}
              sx={{ textAlign: "start", color: "text.secondary" }}
            >
              This passage does not support the answer
            </Link>
          ))}
      </Stack>
    </Paper>
  );
}

// What the reading gave in all, or that it is under way, over the notes of the part shown
function ReadingSummary({ parts, reading, editable }: { parts: Part[]; reading: DocumentReading; editable: boolean }) {
  if (reading.running) {
    return (
      <Typography variant="description">
        The AI is reading your document. Its suggestions show here once it is done.
      </Typography>
    );
  }
  if (!editable || !reading.finished) {
    return null;
  }
  const suggested = parts.flatMap(getPartQuestions).filter(question => question.provenance !== undefined).length;
  const left = parts.flatMap(getUnconfirmed).length;
  return (
    <>
      <Typography variant="description">
        {`The AI suggested ${suggested} ${suggested === 1 ? "answer" : "answers"} from your document. `}
        {left > 0 ? `${left} still to confirm. ` : "You have gone through them all. "}
        <Link component="button" type="button" variant="body2" onClick={reading.retry}>Read again</Link>
      </Typography>
      {reading.note && <Typography variant="description">{reading.note}</Typography>}
    </>
  );
}

interface AiNotesProps extends Pick<AiNoteProps, "besideQuestion" | "disabled"> {
  parts: Part[];
  // The questions to list the notes of
  questions: FormQuestion[];
  reading: DocumentReading;
  selected?: string;
  onSelect: (question: FormQuestion) => void;
  onShowQuestion: (question: FormQuestion) => void;
  onShowPassage: (question: FormQuestion, passage: ProvenancePassage) => void;
  onRejectEvidence: (question: FormQuestion, rejected: boolean) => void;
}

// What the AI read in the documents for the answers of the part shown
function AiNotes({
  parts, questions, reading, selected, besideQuestion, disabled, onSelect, onShowQuestion, onShowPassage,
  onRejectEvidence,
}: AiNotesProps) {
  return (
    <Stack sx={{ gap: 1.5 }}>
      <ReadingSummary parts={parts} reading={reading} editable={!disabled} />
      {!reading.running && questions.map(question => (
        <AiNote
          key={question.path}
          question={question}
          selected={question.path === selected}
          besideQuestion={besideQuestion}
          disabled={disabled}
          onSelect={() => onSelect(question)}
          onShowQuestion={() => onShowQuestion(question)}
          onShowPassage={passage => onShowPassage(question, passage)}
          onRejectEvidence={rejected => onRejectEvidence(question, rejected)}
        />
      ))}
      {!reading.running && questions.length === 0 && (
        <Typography variant="placeholder" sx={{ textAlign: "center", py: 2 }}>
          {reading.finished ? "The AI found nothing for this part." : "Nothing has been read for this part yet."}
        </Typography>
      )}
    </Stack>
  );
}

export default AiNotes;
