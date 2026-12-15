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

import { createElement, useCallback, useEffect, useRef, useState } from "react";

import { Alert, CircularProgress, Stack, Typography } from "@mui/material";

import ErrorBoundary from "@iap/frontend-commons/components/ErrorBoundary";
import Panel from "@iap/frontend-commons/components/Panel";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import type { WorkQueue } from "@iap/frontend-commons/useWorkQueue";

import { areDocumentsSent, getStartingStep, getStep, hasReadAnswers } from "./intake";
import IntakeSteps from "./IntakeSteps";
import {
  getRequirementComponent,
  type FieldState,
  type RequirementComponentProps,
} from "./requirementComponents";
import { registerBuiltinRequirementComponents, useRequirementComponents } from "./requirements";
import {
  type FormQuestion,
  type Requirement,
  type SubmissionForm,
  fetchForm,
  isDocumentRequirement,
  isFormRequirement,
  reviewExtraction,
  saveAnswer,
  toTitle,
} from "./submissionForm";

import type { ReadingPhase } from "./readingProgress";

registerBuiltinRequirementComponents();

const CANNOT_COMPLETE_HERE = (
  <Typography variant="placeholder">This part of the request cannot be completed here yet.</Typography>
);

// What a requirement says under its title. A form a model fills in says so once it did.
function describeRequirement(requirement: Requirement): string | undefined {
  return isFormRequirement(requirement) && requirement.extracted && hasReadAnswers(requirement)
    ? [ requirement.description, "Filled in from your uploaded document. Check each answer." ]
      .filter(Boolean).join(" ")
    : requirement.description;
}

// What a requirement asks for, drawn by the component registered for its kind. A kind with no
// component says it cannot be completed here yet.
function RequirementBody(props: RequirementComponentProps) {
  const Body = getRequirementComponent(props.requirement);
  if (!Body) {
    return CANNOT_COMPLETE_HERE;
  }
  // react-hooks/static-components refuses <Body/> for a component chosen during render
  return createElement(Body, props);
}

// The editor of a submission. It saves each answer once it is finished, and then reads the form
// again. Which questions apply depends on the answers, and only the server decides it. A question
// that stops applying is absent from the next read.
//
// Each save, of an answer or of a file a requirement's component attaches, goes through `queue`, the
// queue of the work on this submission. It starts once the work before it has settled. Two saves
// of one submission in flight together would be rival commits, and the engine refuses the one that
// loses.
//
// `onChanged` hears that a save or an attachment went through, so that the page can read the
// submission again. `reading` says a document is being read for answers. Until the reading ends, the
// forms are hidden and every other requirement is turned off: the reading is adding suggestions to the
// questions, and an answer saved at the same time could clash with it. `phase` is where the page's
// progress bar shows that reading, for the steps to say what they wait for. `onSent` hears that the
// documents were sent to be read, and settles once `reading` says whether they are, before the next step
// shows.
function SubmissionEditor({ path, queue, reading = false, phase, onSent, onChanged }: {
  path: string;
  queue: WorkQueue;
  reading?: boolean;
  phase?: ReadingPhase;
  onSent?: () => Promise<void>;
  onChanged?: () => void;
}) {
  const [ form, setForm ] = useState<SubmissionForm>();
  const [ error, setError ] = useState<string>();
  // The step the submitter moved to, absent until they move: the form then says where to start
  const [ step, setStep ] = useState<number>();
  // The save state of each field, by question path; absent until the field is first saved
  const [ states, setStates ] = useState<Record<string, FieldState | undefined>>({});
  // The token of the newest read of the form. Answers finished in quick succession each read the form
  // again, and the reads can land out of order. Only the newest is applied, or an older form would put
  // back what a newer one replaced.
  const latestFormRead = useRef(0);
  const doFetch = useAuthenticatedFetch();
  // A requirement drawn by another module's component waits for that component to load. Until then
  // it would show as something that cannot be completed here.
  const componentsReady = useRequirementComponents();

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

  const answered = useCallback((question: FormQuestion, values: string[]) => {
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

  // Reads the form again after a requirement's component changed the submission, such as by
  // attaching a file. The read holds the newest token, so it waits for the saves queued before it: read
  // before one of them committed, it would put back what that save replaced.
  const changed = useCallback(() => {
    const token = latestFormRead.current + 1;
    latestFormRead.current = token;
    onChanged?.();
    queue.afterQueued(() => reload(token)).catch((e: unknown) => setError(messageOf(e)));
  }, [ queue, reload, onChanged ]);

  // Whether the forms wait for a reading: until it ended and the form was loaded again, so that they come
  // back with what the reading added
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

  if (error) {
    return <Alert severity="error">{error}</Alert>;
  }
  if (!form || !componentsReady) {
    return <CircularProgress aria-label="Loading the request" />;
  }

  // A request whose documents a model reads is filled in by steps, while it can still be changed
  const inSteps = form.readsDocuments === true && form.editable;
  const shownStep = step ?? getStartingStep(form);
  const panels = form.requirements
    .filter(requirement => !inSteps || getStep(requirement) === shownStep)
    .filter(requirement => !awaitingReading || !isFormRequirement(requirement))
    .map(requirement => (
      <Panel
        key={requirement.name}
        title={toTitle(requirement.label || requirement.name)}
        subtitle={describeRequirement(requirement)}
      >
        <ErrorBoundary fallback={CANNOT_COMPLETE_HERE}>
          <RequirementBody
            path={path}
            requirement={requirement}
            disabled={!form.editable || reading
              || (inSteps && isDocumentRequirement(requirement) && areDocumentsSent(form))}
            states={states}
            onAnswered={answered}
            onRejectEvidence={rejectEvidence}
            queueSave={queue.enqueue}
            onChanged={changed}
          />
        </ErrorBoundary>
      </Panel>
    ));

  return (
    <Stack spacing={2}>
      <Typography variant="h5">{form.title}</Typography>
      { !form.editable && (
        <Alert severity="info">
          This request can no longer be changed. It is shown as it was submitted.
        </Alert>
      ) }
      { inSteps
        ? (
          <IntakeSteps
            path={path}
            form={form}
            step={shownStep}
            reading={awaitingReading}
            phase={phase}
            onSent={onSent}
            onStep={setStep}
            onChanged={changed}
          >
            {panels}
          </IntakeSteps>
        )
        : panels }
      { form.requirements.length === 0 && (
        <Typography variant="placeholder">This request asks nothing yet.</Typography>
      ) }
    </Stack>
  );
}

export default SubmissionEditor;
