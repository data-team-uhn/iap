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

import type { ReactElement } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { appTheme } from "@iap/frontend-commons/appTheme";
import { AiNoteCard } from "@iap/submissions/AiNotes";
import type { ReviewNote } from "@iap/submissions/review/reviewData";
import { QUESTION, type FormQuestion } from "@iap/submissions/submissionForm";

const question: FormQuestion = { name: "keyHolder", type: QUESTION, path: "identifiability/keyHolder",
  text: "Who holds the linking key?", dataType: "text", minAnswers: 1, maxAnswers: 1, options: [],
  value: [ "No key exists" ] };

const note = (kind: "evidence" | "contradiction"): ReviewNote => ({ id: "/x/extraction", kind, text: "", author: "",
  created: "", mine: false, subjects: [], replies: [], question: question.path, extracted: "team",
  reasoning: "The protocol says the PI holds a key.", passage: { quote: "Only the PI has the key", page: 11 } });

// The app's theme, which has the palettes the AI's marks are tinted with
const themed = (element: ReactElement) => render(<ThemeProvider theme={appTheme} defaultMode="light">{element}</ThemeProvider>);

describe("AiNoteCard", () => {
  it("says in words that the AI found a mismatch, quoting the protocol, with the answer and what the protocol suggests", () => {
    themed(<AiNoteCard note={note("contradiction")} question={question} />);

    expect(screen.getByText("AI-found mismatch")).toBeInTheDocument();
    expect(screen.getByText("“Only the PI has the key”")).toBeInTheDocument();
    expect(screen.getByText("No key exists")).toBeInTheDocument();
    expect(screen.getByText("team")).toBeInTheDocument();
    expect(screen.getByText("The protocol says the PI holds a key.")).toBeInTheDocument();
  });

  it("names a linked answer, and leads to its question and to the passage in the protocol", async () => {
    const onShowQuestion = vi.fn();
    const onShowPassage = vi.fn();
    themed(<AiNoteCard note={note("evidence")} question={question}
      onShowQuestion={onShowQuestion} onShowPassage={onShowPassage} />);

    expect(screen.getByText("AI linked answer")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Who holds the linking key?" }));
    await userEvent.click(screen.getByRole("button", { name: "In the protocol, page 11" }));

    expect(onShowQuestion).toHaveBeenCalled();
    expect(onShowPassage).toHaveBeenCalled();
  });
});
