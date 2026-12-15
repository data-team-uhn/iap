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

// Which step of a reading to show. Parsing reports only that it ended. Digesting is the model
// checking the parsed documents. The submitter's Next then has the forms read: extraction and
// validation share the model call, which reports nothing until it is done, so those two are walked
// on a clock.

export const READING_PHASES = [ "parsing", "digesting", "extraction", "validation" ] as const;

export type ReadingPhase = typeof READING_PHASES[number];

export const PHASE_LABEL: Record<ReadingPhase, string> = {
  parsing: "Parsing",
  digesting: "Digesting",
  extraction: "Extraction",
  validation: "Validation",
};

// After the job has had the reading this long, the step moves from extraction to validation. The
// call itself does not say when one becomes the other.
const EXTRACTION_WINDOW_MS = 45_000;

export interface ReadingSignals {
  parsed?: boolean;
  reading?: boolean;
  step?: "checks" | "answers";
}

interface ReadingOutcome extends ReadingSignals {
  status: string;
  retryable?: boolean;
}

// Which step is the current one. `sinceReadingMs` is how long the job has been reading the forms.
export function getPhase(signals: ReadingSignals, sinceReadingMs: number): ReadingPhase {
  if (signals.parsed !== true) {
    return "parsing";
  }
  if (signals.step === "checks" || (signals.step === undefined && signals.reading !== true)) {
    return "digesting";
  }
  return sinceReadingMs < EXTRACTION_WINDOW_MS ? "extraction" : "validation";
}

// Which step a failed reading stopped on. A parse the daemon rejected stops on parsing. Anything else
// stopped while the model was asked: about the documents, which is digesting, or for the answers,
// which is extraction. Validation has no failure of its own.
export function getFailedPhase(extraction: ReadingOutcome): ReadingPhase | undefined {
  if (extraction.status !== "failed") {
    return undefined;
  }
  if (extraction.retryable === true || extraction.parsed === false) {
    return "parsing";
  }
  return extraction.step === "checks" ? "digesting" : "extraction";
}

// Whether the documents were checked and nothing runs until the submitter asks for the answers
export function isWaitingForNext(extraction: ReadingOutcome): boolean {
  return extraction.status === "done" && extraction.step === "checks";
}

// The index of the step to show the bar at. Once the answers are read it is past the last step, so
// every step shows as completed.
export function getActiveStep(extraction: ReadingOutcome, sinceReadingMs: number): number {
  if (isWaitingForNext(extraction)) {
    return READING_PHASES.indexOf("extraction");
  }
  if (extraction.status === "done") {
    return READING_PHASES.length;
  }
  return READING_PHASES.indexOf(getFailedPhase(extraction) ?? getPhase(extraction, sinceReadingMs));
}
