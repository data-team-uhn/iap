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

import {
  FormControl,
  FormControlLabel,
  FormHelperText,
  Radio,
  RadioGroup,
} from "@mui/material";

import { registerAnswerComponent } from "../answerComponents";
import { isRequired } from "../submissionForm";
import { QuestionHeading } from "./QuestionHeading";
import { StatusCorner } from "./StatusCorner";
import { pendingSuggestion, SuggestedLabel, suggestedOptionClick, suggestedOptionSx } from "./suggestion";

import type { AnswerComponentCandidate, AnswerComponentProps } from "../answerComponents";

// A yes or no answer, as a pair of radio buttons. A pick is a finished answer, so it is saved at once.
// A single checkbox would show "no" and "not answered yet" the same way.
function BooleanAnswer({ question, values, disabled, onAnswered, suggestion, status }: AnswerComponentProps) {
  const pending = pendingSuggestion(suggestion, values);
  const labelId = `${question.path}-label`;
  // PRETOTYPE: the option the AI picked, marked so, a click on it also choosing the AI's note
  const option = (value: string, label: string) => (pending?.values[0] === value
    ? <FormControlLabel value={value} control={<Radio required={isRequired(question)} />}
      label={<SuggestedLabel label={label} suggestion={pending} confirm />} sx={suggestedOptionSx}
      onClick={suggestedOptionClick(pending)} data-suggestion />
    : <FormControlLabel value={value} control={<Radio required={isRequired(question)} />} label={label} />);
  return (
    <FormControl disabled={disabled} fullWidth>
      <QuestionHeading question={question} id={labelId} />
      {/* `required` is on each radio, since the FormControl does not forward it; the question says it, not each
          option */}
      <RadioGroup row aria-labelledby={labelId} sx={{ position: "relative", "& .MuiFormControlLabel-asterisk": { display: "none" } }} value={values[0] ?? ""}
        onChange={event => onAnswered([ event.target.value ])}>
        {option("true", "Yes")}
        {option("false", "No")}
        <StatusCorner status={status} />
      </RadioGroup>
      {question.description && <FormHelperText>{question.description}</FormHelperText>}
    </FormControl>
  );
}

export const booleanAnswerCandidate: AnswerComponentCandidate = question =>
  question.dataType === "boolean" ? [ BooleanAnswer, 50 ] : null;

registerAnswerComponent(booleanAnswerCandidate);

export default BooleanAnswer;
