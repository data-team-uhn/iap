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
import { isRequired } from "../submissionForm";
import { answerWhenLeft } from "./answerWhenLeft";
import { QuestionHeading } from "./QuestionHeading";
import { ConfirmAdornment, pendingSuggestion, suggestedFieldSx, SuggestionLabel } from "./suggestion";

import type { AnswerComponentCandidate, AnswerComponentProps } from "../answerComponents";

// A number.
function NumberAnswer({ question, values, disabled, onChange, onAnswered, suggestion }: AnswerComponentProps) {
  const id = useId();
  const pending = pendingSuggestion(suggestion, values);
  const whole = question.dataType === "long";

  return (<>
    <QuestionHeading question={question} htmlFor={id} />
    <TextField
      id={id}
      // PRETOTYPE: until confirmed or changed, the frame calls it an AI suggestion
      label={pending && <SuggestionLabel />}
      type="number"
      required={isRequired(question)}
      disabled={disabled}
      fullWidth
      value={(pending?.values ?? values)[0] ?? ""}
      sx={pending ? suggestedFieldSx : undefined}
      // PRETOTYPE: a click on an AI suggestion chooses its note, which says where the AI read it
      onClick={pending?.onShow}
      data-suggestion={pending ? true : undefined}
      slotProps={{
        inputLabel: pending && { shrink: true, required: false },
        input: pending && { endAdornment: <ConfirmAdornment suggestion={pending} /> },
        // A step of 1 makes the browser refuse decimals, and `any` allows them. A long's bounds are
        // rounded inwards, since `min` is also where the steps start counting from.
        htmlInput: {
          step: whole ? 1 : "any",
          inputMode: whole ? "numeric" : "decimal",
          min: whole && question.minValue !== undefined ? Math.ceil(question.minValue) : question.minValue,
          max: whole && question.maxValue !== undefined ? Math.floor(question.maxValue) : question.maxValue,
        },
      }}
      helperText={question.description}
      onChange={event => onChange([ event.target.value ])}
      onBlur={pending ? undefined : answerWhenLeft(onAnswered)}
    />
  </>);
}

export const numberAnswerCandidate: AnswerComponentCandidate = question =>
  question.dataType === "long" || question.dataType === "double" ? [ NumberAnswer, 50 ] : null;

registerAnswerComponent(numberAnswerCandidate);

export default NumberAnswer;
