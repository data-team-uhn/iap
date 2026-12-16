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
  FormLabel,
  Radio,
  RadioGroup,
} from "@mui/material";

import { registerAnswerComponent } from "../answerComponents";
import { isRequired } from "../submissionForm";
import { questionLabel } from "./label";

import type { AnswerComponentCandidate, AnswerComponentProps } from "../answerComponents";

// A yes or no answer, as a pair of radio buttons. A pick is a finished answer, so it is saved at once.
// A single checkbox would show "no" and "not answered yet" the same way.
function BooleanAnswer({ question, values, disabled, onAnswered }: AnswerComponentProps) {
  // Set on the input, since `required` on the Radio puts an asterisk on every option
  const radio = <Radio slotProps={{ input: { required: isRequired(question) } }} />;

  return (
    <FormControl required={isRequired(question)} disabled={disabled} component="fieldset">
      <FormLabel component="legend">{questionLabel(question)}</FormLabel>
      <RadioGroup row value={values[0] ?? ""} onChange={event => onAnswered([ event.target.value ])}>
        <FormControlLabel value="true" control={radio} label="Yes" />
        <FormControlLabel value="false" control={radio} label="No" />
      </RadioGroup>
      {question.description && <FormHelperText>{question.description}</FormHelperText>}
    </FormControl>
  );
}

export const booleanAnswerCandidate: AnswerComponentCandidate = question =>
  question.dataType === "boolean" ? [ BooleanAnswer, 50 ] : null;

registerAnswerComponent(booleanAnswerCandidate);

export default BooleanAnswer;
