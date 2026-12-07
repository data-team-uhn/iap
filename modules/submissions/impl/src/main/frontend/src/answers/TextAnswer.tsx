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

import { useId } from "react";

import { TextField } from "@mui/material";

import { registerAnswerComponent } from "../answerComponents";
import { countGuidance, isMultiple, isRequired } from "../submissionForm";
import { QuestionHeading } from "./QuestionHeading";
import { fieldEnd, pendingSuggestion, suggestedFieldSx, SuggestionLabel } from "./suggestion";

import type { AnswerComponentCandidate, AnswerComponentProps } from "../answerComponents";

// Typed-in text, one value per line where several are allowed.
function TextAnswer({ question, values, disabled, onChange, onAnswered, suggestion, status }: AnswerComponentProps) {
  const many = isMultiple(question);
  const helperText = many
    ? [ question.description, "One per line.", countGuidance(question, "Give") ].filter(Boolean).join(" ")
    : question.description;
  const id = useId();
  const pending = pendingSuggestion(suggestion, values);
  const shown = pending?.values ?? values;

  return (<>
    <QuestionHeading question={question} htmlFor={id} />
    <TextField
      id={id}
      // PRETOTYPE: until confirmed or changed, the frame calls it an AI suggestion
      label={pending && <SuggestionLabel />}
      required={isRequired(question)}
      disabled={disabled}
      // Grown to the whole text, however long, as the AI's suggestions can be; one value keeps to one line of
      // writing, the field only wrapping it
      multiline
      onKeyDown={many ? undefined : event => {
        if (event.key === "Enter") {
          event.preventDefault();
        }
      }}
      minRows={many ? 2 : undefined}
      fullWidth
      value={many ? shown.join("\n") : shown[0] ?? ""}
      slotProps={{ inputLabel: pending && { shrink: true, required: false },
        input: fieldEnd(pending, status, true) }}
      sx={pending ? suggestedFieldSx : undefined}
      // PRETOTYPE: a click on an AI suggestion chooses its note, which says where the AI read it
      onClick={pending?.onShow}
      data-suggestion={pending ? true : undefined}
      helperText={helperText}
      onChange={event => onChange(many ? event.target.value.split("\n") : [ event.target.value ])}
      // Blank lines and a blank field are not answers, so a cleared field sends no values. Each value
      // is trimmed, since the server drops a blank one. Untrimmed, a field of spaces would be sent
      // again each time it is left.
      // An AI suggestion left as it is stays the AI's, so leaving the field does not save it
      onBlur={event => !pending && onAnswered(many
        ? event.target.value.split("\n").map(value => value.trim()).filter(Boolean)
        : [ event.target.value.trim() ].filter(Boolean))}
    />
  </>);
}

export const textAnswerCandidate: AnswerComponentCandidate = question =>
  question.dataType === "text" ? [ TextAnswer, 10 ] : null;

registerAnswerComponent(textAnswerCandidate);

export default TextAnswer;
