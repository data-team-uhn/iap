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

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { appTheme } from "@iap/frontend-commons/appTheme";
import type { AnswerComponent } from "@iap/submissions/answerComponents";
import BooleanAnswer from "@iap/submissions/answers/BooleanAnswer";
import ChoiceAnswer from "@iap/submissions/answers/ChoiceAnswer";
import TextAnswer from "@iap/submissions/answers/TextAnswer";
import { QUESTION, type FormQuestion } from "@iap/submissions/submissionForm";

import { ControlledAnswer } from "./controlled.fixture";

function renderSuggested(component: AnswerComponent, values: string[], overrides: Partial<FormQuestion> = {},
  status?: string) {
  const question: FormQuestion = {
    name: "reason", type: QUESTION, path: "details/reason", text: "Why?",
    dataType: "text", minAnswers: 0, maxAnswers: 1, options: [], value: [], ...overrides,
  };
  const onAnswered = vi.fn();
  const suggestion = { values, onConfirm: vi.fn(), onShow: vi.fn() };
  render(
    <ThemeProvider theme={appTheme}>
      <ControlledAnswer component={component} question={question} onAnswered={onAnswered}
        suggestion={values.length > 0 ? suggestion : undefined} status={status} />
    </ThemeProvider>,
  );
  return { onAnswered, suggestion };
}

describe("an AI suggestion", () => {
  it("fills a text field, a click on it choosing the AI's note, and is not saved by leaving it", async () => {
    const { onAnswered, suggestion } = renderSuggested(TextAnswer, [ "Family visit" ]);
    const input = screen.getByLabelText(/Why/);

    expect(input).toHaveValue("Family visit");
    // Twice, as the frame repeats its label in the gap it leaves for it
    expect(screen.getAllByText("AI suggestion").length).toBeGreaterThan(0);
    await userEvent.click(input);
    expect(suggestion.onShow).toHaveBeenCalled();
    await userEvent.tab();
    expect(onAnswered).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(suggestion.onConfirm).toHaveBeenCalled();
  });

  it("becomes the team's answer once they change it", async () => {
    const { onAnswered } = renderSuggested(TextAnswer, [ "Family visit" ]);
    const input = screen.getByLabelText(/Why/);

    await userEvent.type(input, " abroad");
    await userEvent.tab();

    expect(onAnswered).toHaveBeenCalledWith([ "Family visit abroad" ]);
    expect(screen.queryByText("AI suggestion")).not.toBeInTheDocument();
  });

  it("marks the option the AI picked, without picking it", async () => {
    const { onAnswered, suggestion } = renderSuggested(ChoiceAnswer, [ "b" ], { minAnswers: 1, options: [
      { value: "a", label: "Alpha" }, { value: "b", label: "Beta" } ] });

    expect(screen.getByRole("radio", { name: /Beta/ })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /Beta.*AI suggestion/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Alpha" })).toBeInTheDocument();

    // Its frame chooses the note; only its button picks it
    await userEvent.click(screen.getByText("AI suggestion"));
    await userEvent.click(screen.getByText("Beta"));
    expect(suggestion.onShow).toHaveBeenCalledTimes(2);
    expect(onAnswered).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: /Beta/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(suggestion.onConfirm).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: /Alpha/ }));
    expect(onAnswered).toHaveBeenCalledWith([ "a" ]);
    await userEvent.click(screen.getByRole("radio", { name: /Beta/ }));
    expect(onAnswered).toHaveBeenCalledWith([ "b" ]);
  });

  it("confirms every option the AI picked from the first of them", async () => {
    const { suggestion } = renderSuggested(ChoiceAnswer, [ "a", "b" ], { maxAnswers: 0, options: [
      { value: "a", label: "Alpha" }, { value: "b", label: "Beta" } ] });

    expect(screen.getAllByRole("button", { name: "Confirm all" })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Confirm all" }));
    expect(suggestion.onConfirm).toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: /Alpha/ })).not.toBeChecked();
  });

  it("marks yes or no the same way", () => {
    renderSuggested(BooleanAnswer, [ "false" ], { dataType: "boolean" });

    expect(screen.getByRole("radio", { name: /No.*AI suggestion/ })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Yes" })).toBeInTheDocument();
  });

  it("is confirmed where the save then says how it stands, at the end of the field", () => {
    renderSuggested(TextAnswer, [ "Family visit" ], {}, "Saved");

    expect(screen.getByRole("button", { name: "Confirm" })).toBeInTheDocument();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("leaves the end of a field to how its save stands once there is none", () => {
    renderSuggested(TextAnswer, [], {}, "Saved");

    expect(screen.getByText("Saved").closest(".MuiInputAdornment-root")).not.toBeNull();
  });

  it("says how the save of a choice stands at the end of its question", () => {
    renderSuggested(ChoiceAnswer, [], { options: [ { value: "a", label: "Alpha" } ] }, "Saved");

    expect(screen.getByText("Saved").closest(".MuiInputAdornment-root")).toBeNull();
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });
});
