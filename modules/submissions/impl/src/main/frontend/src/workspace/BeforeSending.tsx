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

import { Link, Stack, Typography } from "@mui/material";

import { type Part, getPartQuestions, getSavedStatus, getUnanswered, getUnconfirmed, isMissingDocument } from "./parts";
import { questionLabel } from "../answers/label";

import type { FormQuestion } from "../submissionForm";

// What is left to do in one way, or to look at once more
interface Group {
  title: string;
  // Each a question, or, for a missing document, the part alone
  entries: { part: Part; question?: FormQuestion }[];
}

function getGroups(parts: Part[]): Group[] {
  const collect = (pick: (part: Part) => FormQuestion[]) =>
    parts.flatMap(part => pick(part).map(question => ({ part, question })));
  return [
    { title: "Still to upload", entries: parts.filter(isMissingDocument).map(part => ({ part })) },
    { title: "Still to answer", entries: collect(getUnanswered) },
    { title: "AI suggestions to confirm", entries: collect(getUnconfirmed) },
    {
      title: "Answered differently from your document",
      entries: collect(part => getPartQuestions(part)
        .filter(question => question.value.length > 0 && getSavedStatus(question) === "changed")),
    },
  ].filter(group => group.entries.length > 0);
}

// How many things the list names, for its tab
export function countBeforeSending(parts: Part[]): number {
  return getGroups(parts).reduce((sum, group) => sum + group.entries.length, 0);
}

// What to look at before the submission is sent, each leading to its place. It is worked out from the form
// alone, and holds nothing back: the server says what a submission must have.
function BeforeSending({ parts, onGo, onShowQuestion }: {
  parts: Part[];
  onGo: (part: Part) => void;
  onShowQuestion: (question: FormQuestion) => void;
}) {
  const groups = getGroups(parts);
  if (groups.length === 0) {
    return <Typography variant="placeholder">Nothing is left to do. You can send your submission.</Typography>;
  }
  return (
    <Stack sx={{ gap: 2 }}>
      {groups.map(({ title, entries }) => (
        <Stack key={title} component="section" aria-label={title} sx={{ gap: 0.75, alignItems: "flex-start" }}>
          <Typography variant="subtitle2" component="h3">{title}</Typography>
          {entries.map(({ part, question }) => (
            <Link
              key={question?.path ?? part.name}
              component="button"
              type="button"
              variant="body2"
              onClick={() => question ? onShowQuestion(question) : onGo(part)}
              sx={{ textAlign: "start" }}
            >
              {question ? questionLabel(question) : part.label}
            </Link>
          ))}
        </Stack>
      ))}
    </Stack>
  );
}

export default BeforeSending;
