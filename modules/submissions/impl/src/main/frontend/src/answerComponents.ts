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

import type { ReactElement, ReactNode } from "react";

import { type Candidate, createCandidateRegistry } from "@iap/frontend-commons/candidateRegistry";

import type { FormQuestion } from "./submissionForm";

// Which component draws the answer to each question

export interface AnswerComponentProps {
  question: FormQuestion;
  // The answer as it stands: the saved values, or what is being typed
  values: string[];
  disabled: boolean;
  // Called as the answer changes, before it is finished, so that the input shows what was typed
  onChange: (values: string[]) => void;
  // Called with the values to save when the answer is finished. Each component decides when that is
  // for its own kind of input, such as when a field is left or an option picked.
  onAnswered: (values: string[]) => void;
  // How the save of the answer stands, while there is something to say: shown at the bottom right, inside a text
  // field or under the options, so that it takes no room of its own
  status?: ReactNode;
  // PRETOTYPE: what the AI read for a question not answered yet, shown in the input for the team to confirm, or
  // change, which makes it theirs; never saved until then
  suggestion?: AnswerSuggestion;
}

export interface AnswerSuggestion {
  values: string[];
  onConfirm: () => void;
  // Where the AI read it, beside the page
  onShow: () => void;
}

export type AnswerComponent = (props: AnswerComponentProps) => ReactElement | null;

// How well a component suits a question
export type AnswerComponentCandidate = Candidate<FormQuestion, AnswerComponent>;

// The `window` property holding the candidates, shared by every bundle that contributes a question type
export const STORE_KEY = "__iapAnswerComponents";

const registry = createCandidateRegistry<FormQuestion, AnswerComponent>(STORE_KEY);

// Offers a component for the questions it recognizes
export const registerAnswerComponent = registry.register;

export const clearAnswerComponents = registry.clear;

/**
 * The registered component that fits this question best, or null when none does.
 *
 * There is no default component. An input not meant for the question would store a value the schema
 * does not accept.
 */
export const getAnswerComponent = registry.get;
