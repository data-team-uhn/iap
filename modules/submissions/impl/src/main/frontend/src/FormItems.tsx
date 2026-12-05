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

// How a submission's answers read, laid out by its schema's forms and sections, without editing them.

import { Box, Stack, Typography } from "@mui/material";

import { type SerializedNode, childrenOfType, isNode } from "@iap/frontend-commons/serializedNode";

import { MarkedAnswer } from "./AnswerMarks";

export function formatValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(entry => formatValue(entry)).join(", ");
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  // Anything else, such as a nested node or a missing value, reads as no answer
  return ["string", "number"].includes(typeof value) ? String(value) : "";
}

// What a stored value reads as: the label of the option it picks, when the question offers one; a yes or no question's,
// stored as text, as yes or no
function labelled(question: SerializedNode, value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(entry => labelled(question, entry));
  }
  if (question.dataType === "boolean" && (value === "true" || value === "false")) {
    return value === "true";
  }
  const option = childrenOfType(question, "sch/AnswerOption").find(child => child.value === value);
  return option === undefined ? value : option.label ?? option.value;
}

// One question with its answer, or with a placeholder when it is unanswered.
function QuestionRow({ question, answers }: { question: SerializedNode; answers: SerializedNode[] }) {
  const answer = answers.find(candidate =>
    isNode(candidate.question) && candidate.question["@path"] === question["@path"]);
  const value = answer && formatValue(labelled(question, answer.value));
  return (
    // Found by its path, for a note about it to point it out
    <Box data-question={String(question["@path"])}>
      <Typography variant="subtitle2">{String(question.text ?? question["@name"])}</Typography>
      <MarkedAnswer question={String(question["@path"])}>
        {value
          ? <Typography>{value}</Typography>
          : <Typography variant="placeholder">Not answered yet</Typography>}
      </MarkedAnswer>
    </Box>
  );
}

// The items of a form or section: questions, and nested sections with their own headings.
export function FormItems(
  { container, answers, level }: { container: SerializedNode; answers: SerializedNode[]; level: number },
) {
  const items = Object.values(container).filter(isNode);
  return (
    <Stack spacing={2}>
      {items.map((item, index) => {
        if (item["sling:resourceType"] === "sch/Question") {
          return <QuestionRow key={"item-" + index} question={item} answers={answers} />;
        }
        if (item["sling:resourceType"] === "sch/Section") {
          return (
            <Box key={"item-" + index}>
              <Typography variant={level === 0 ? "subtitle1" : "subtitle2"} sx={{ fontWeight: "bold", mb: 1 }}>
                {String(item.title ?? item["@name"])}
              </Typography>
              {item.description
                ? <Typography variant="description">{formatValue(item.description)}</Typography>
                : null}
              <FormItems container={item} answers={answers} level={level + 1} />
            </Box>
          );
        }
        return null;
      })}
    </Stack>
  );
}
