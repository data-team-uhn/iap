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

import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import type { WorkQueue } from "@iap/frontend-commons/useWorkQueue";

import { type FormQuestion, type SubmissionForm, fetchForm, reviewExtraction, saveAnswer } from "./submissionForm";

import type { FieldState } from "./requirementComponents";

export interface LoadedForm {
  // Absent until it is first read
  form?: SubmissionForm;
  // Why the form could not be read
  error?: string;
  // The save state of each field, by question path; absent until the field is first saved
  states: Record<string, FieldState | undefined>;
  // Whether the forms wait for a reading: until it ended and the form was loaded again, so that they come
  // back with what the reading added
  awaitingReading: boolean;
  // Saves an answer, then reads the form again
  saveField: (question: FormQuestion, values: string[]) => void;
  // Records whether the quotes behind a suggestion support it
  rejectEvidence: (question: FormQuestion, rejected: boolean) => void;
  // Reads the form again after something else changed the submission, such as an attached file
  readFormAgain: () => void;
}

// The form of a submission, and the saves of its answers. Which questions apply depends on the answers,
// and only the server decides it, so the form is read again after each save.
//
// Each save goes through `queue`, the queue of the work on this submission. Two saves of one submission
// in flight together would be rival commits, and the engine refuses the one that loses. `onChanged` hears
// that a save went through. `reading` says a document is being read for answers.
export function useSubmissionForm({ path, queue, reading, onChanged }: {
  path: string;
  queue: WorkQueue;
  reading: boolean;
  onChanged?: () => void;
}): LoadedForm {
  const [ form, setForm ] = useState<SubmissionForm>();
  const [ error, setError ] = useState<string>();
  const [ states, setStates ] = useState<Record<string, FieldState | undefined>>({});
  // The token of the newest read of the form. Answers finished in quick succession each read the form
  // again, and the reads can land out of order. Only the newest is applied, or an older form would put
  // back what a newer one replaced.
  const latestFormRead = useRef(0);
  const doFetch = useAuthenticatedFetch();

  const reload = useCallback((token: number) => fetchForm(doFetch, path).then(next => {
    if (token === latestFormRead.current) {
      setForm(next);
      setError(undefined);
    }
  }), [ doFetch, path ]);

  useEffect(() => {
    const token = latestFormRead.current;
    reload(token).catch((e: unknown) => setError(messageOf(e)));
  }, [ reload ]);

  const saveField = useCallback((question: FormQuestion, values: string[]) => {
    const token = latestFormRead.current + 1;
    latestFormRead.current = token;
    setStates(current => ({ ...current, [question.path]: { state: "saving" } }));
    queue.enqueue(() => saveAnswer(doFetch, path, question.path, values))
      // The field's own outcome, applied even when a later answer has overtaken this one. Handled
      // here rather than in the trailing catch, which is for the read alone.
      .then(
        () => {
          setStates(current => ({ ...current, [question.path]: { state: "saved" } }));
          onChanged?.();
        },
        (e: unknown) => setStates(current => (
          { ...current, [question.path]: { state: "failed", error: messageOf(e) } })),
      )
      // Read again whichever way the save went. This save holds the newest token, so no other read
      // would be applied.
      .then(() => reload(token))
      // A failed read is reported for the form, not for the field
      .catch((e: unknown) => setError(messageOf(e)));
  }, [ doFetch, path, reload, queue, onChanged ]);

  // A note about the quotes changes no answer, so only the form is read again to show it
  const rejectEvidence = useCallback((question: FormQuestion, rejected: boolean) => {
    const token = latestFormRead.current + 1;
    latestFormRead.current = token;
    queue.enqueue(() => reviewExtraction(doFetch, path, question.path, rejected))
      .then(
        () => reload(token),
        (e: unknown) => setStates(current => (
          { ...current, [question.path]: { state: "failed", error: messageOf(e) } })),
      )
      .catch((e: unknown) => setError(messageOf(e)));
  }, [ doFetch, path, reload, queue ]);

  // The read holds the newest token, so it waits for the saves queued before it: read before one of them
  // committed, it would put back what that save replaced
  const readFormAgain = useCallback(() => {
    const token = latestFormRead.current + 1;
    latestFormRead.current = token;
    onChanged?.();
    queue.afterQueued(() => reload(token)).catch((e: unknown) => setError(messageOf(e)));
  }, [ queue, reload, onChanged ]);

  const [ awaitingReading, setAwaitingReading ] = useState(reading);
  if (reading && !awaitingReading) {
    setAwaitingReading(true);
  }
  useEffect(() => {
    if (awaitingReading && !reading) {
      const token = latestFormRead.current + 1;
      latestFormRead.current = token;
      reload(token)
        .catch((e: unknown) => setError(messageOf(e)))
        .finally(() => setAwaitingReading(false));
    }
  }, [ awaitingReading, reading, reload ]);

  return { form, error, states, awaitingReading, saveField, rejectEvidence, readFormAgain };
}
