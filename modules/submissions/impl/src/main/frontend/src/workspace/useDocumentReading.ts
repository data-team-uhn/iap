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

import { useCallback, useEffect, useRef, useState } from "react";

import { type AuthenticatedFetch, useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";

import { getMissingDocuments, isCategoryConfirmed } from "../intake";
import { getActiveStep, isWaitingForNext } from "../readingProgress";
import {
  type ExtractionState,
  type SubmissionForm,
  describeBlock,
  readAgain,
  runMainExtraction,
  sendDocuments,
} from "../submissionForm";

// What the submitter can do next about the reading: have the documents read, or have the reading go on that
// stopped after the documents were checked
export type ReadingOffer = "read" | "goOn";

export interface DocumentReading {
  // Whether the documents are being read, or the next step of it is about to start
  running: boolean;
  // Which step of the reading the progress bar shows
  activeStep: number;
  offer?: ReadingOffer;
  // Whether the whole reading ended, with or without an answer for every question
  finished: boolean;
  // What went wrong, or what the reading had to say
  problem?: { severity: "error" | "warning"; message: string; canRetry: boolean };
  note?: string;
  start: (offer: ReadingOffer) => void;
  retry: () => void;
  stop: () => void;
}

// Whether the checks of the documents ended well enough for the answers to be read from them
function canGoOn(form: SubmissionForm): boolean {
  return form.extraction !== undefined && isWaitingForNext(form.extraction)
    && describeBlock(form.extraction) === undefined && isCategoryConfirmed(form);
}

function getOffer(form: SubmissionForm): ReadingOffer | undefined {
  if (!form.editable || form.readsDocuments !== true) {
    return undefined;
  }
  if (form.extraction === undefined) {
    return getMissingDocuments(form).length === 0 ? "read" : undefined;
  }
  return canGoOn(form) ? "goOn" : undefined;
}

function describeProblem(form: SubmissionForm): DocumentReading["problem"] {
  const { extraction, editable } = form;
  const block = describeBlock(extraction);
  if (block !== undefined) {
    // A document the model is sure is the wrong one gets the same answer again
    return { severity: "warning", message: block, canRetry: false };
  }
  return extraction?.status === "failed"
    ? { severity: "error", message: extraction.message ?? "The document could not be read.", canRetry: editable }
    : undefined;
}

// The form is not read again while a reading runs, so `taken` tells that the parse ended
function getProgress(extraction: ExtractionState | undefined, reading: boolean, taken: boolean): number {
  if (extraction === undefined) {
    return 0;
  }
  if (!reading) {
    return getActiveStep(extraction);
  }
  return getActiveStep({ ...extraction, status: "running", ...taken ? { parsed: true, reading: true } : {} });
}

// The reading of a submission's documents, as one step to the submitter. The server does it in two, the
// checks of the documents and then the answers, so the second is asked for here as soon as the first ends.
// It waits for the submitter only when there is a category to confirm in between.
export function useDocumentReading({ path, form, reading, awaitingReading, taken, checkReading, onChanged, onStop }: {
  path: string;
  form?: SubmissionForm;
  reading: boolean;
  awaitingReading: boolean;
  taken: boolean;
  checkReading: () => Promise<void>;
  // Reads the form again
  onChanged: () => void;
  onStop: () => void;
}): DocumentReading {
  const doFetch = useAuthenticatedFetch();
  const [ busy, setBusy ] = useState(false);
  const [ failure, setFailure ] = useState<string>();
  // Whether the submitter asked for the reading, so that it goes on by itself
  const [ asked, setAsked ] = useState(false);

  const send = useCallback((action: (doFetch: AuthenticatedFetch, path: string) => Promise<void>) =>
    action(doFetch, path)
      // Known to be running before the form says so, or the page would flash back in between
      .then(checkReading)
      .then(onChanged, (e: unknown) => {
        setAsked(false);
        setFailure(messageOf(e));
      }), [ doFetch, path, checkReading, onChanged ]);

  const ask = (action: (doFetch: AuthenticatedFetch, path: string) => Promise<void>) => {
    setBusy(true);
    setFailure(undefined);
    setAsked(true);
    void send(action).finally(() => setBusy(false));
  };

  const goesOn = asked && !busy && !reading && !awaitingReading && form !== undefined && canGoOn(form);
  const sent = useRef(false);
  useEffect(() => {
    if (!goesOn) {
      sent.current = false;
    } else if (!sent.current) {
      sent.current = true;
      void send(runMainExtraction).then(() => setAsked(false));
    }
  }, [ goesOn, send ]);

  const extraction = form?.extraction;
  useEffect(() => {
    // The parse's own reason names the daemon and its paths, so it goes to the console, not the page
    if (extraction?.detail) {
      console.info("Why the document could not be parsed:", extraction.detail);
    }
  }, [ extraction?.detail ]);

  const running = busy || reading || awaitingReading || goesOn;
  const ended = running ? undefined : form;
  const refusal = failure === undefined
    ? undefined
    : { severity: "error", message: failure, canRetry: false } as const;
  return {
    running,
    activeStep: getProgress(extraction, reading, taken || extraction?.reading === true),
    offer: ended && getOffer(ended),
    finished: ended?.extraction?.status === "done" && ended.extraction.step !== "checks",
    problem: refusal ?? (ended && describeProblem(ended)),
    note: ended?.extraction?.status === "done" ? ended.extraction.message : undefined,
    start: offer => ask(offer === "read" ? sendDocuments : runMainExtraction),
    retry: () => ask((fetchWith, where) => readAgain(fetchWith, where, extraction?.retryable === true)),
    stop: () => {
      setAsked(false);
      onStop();
    },
  };
}
