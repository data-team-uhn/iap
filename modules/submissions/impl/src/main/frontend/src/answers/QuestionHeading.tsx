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

import { createContext, useContext, type ReactNode } from "react";

import { Stack, Typography } from "@mui/material";

import { isRequired } from "../submissionForm";
import { questionLabel } from "./label";

import type { FormQuestion } from "../submissionForm";

// What the page puts beside a question's text, such as which reviewer groups ask it; nothing by default
export const QuestionAsideContext = createContext<(question: string) => ReactNode>(() => null);

// A question heading its input, bold in the text's colour, as a form shows it to read, a long question reading as
// well as a short one. It labels the input given by `htmlFor`, or, by `id`, a group of options.
export function QuestionHeading({ question, id, htmlFor }: { question: FormQuestion; id?: string; htmlFor?: string }) {
  const aside = useContext(QuestionAsideContext)(question.path);
  return (
    <Stack direction="row" sx={{ gap: 0.75, flexWrap: "wrap", alignItems: "baseline", mb: 1 }}>
      <Typography variant="body2" component={htmlFor ? "label" : "div"} id={id} htmlFor={htmlFor}
        sx={{ fontWeight: "fontWeightBold", color: "text.primary" }}>
        {/* Kept with the last word, not to be left alone on a line */}
        {questionLabel(question)}{isRequired(question) && "\u00a0*"}
      </Typography>
      {aside}
    </Stack>
  );
}
