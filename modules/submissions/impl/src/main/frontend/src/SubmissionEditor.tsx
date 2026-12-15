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

import { useState } from "react";

import { Alert, CircularProgress, Stack, Typography } from "@mui/material";

import Panel from "@iap/frontend-commons/components/Panel";
import type { WorkQueue } from "@iap/frontend-commons/useWorkQueue";

import { areDocumentsSent, getStartingStep, getStep, hasReadAnswers } from "./intake";
import IntakeSteps from "./IntakeSteps";
import RequirementBody from "./RequirementBody";
import { useRequirementComponents } from "./requirements";
import { type Requirement, isDocumentRequirement, isFormRequirement, toTitle } from "./submissionForm";
import { useSubmissionForm } from "./useSubmissionForm";

import type { ReadingPhase } from "./readingProgress";

// What a requirement says under its title. A form a model fills in says so once it did.
function describeRequirement(requirement: Requirement): string | undefined {
  return isFormRequirement(requirement) && requirement.extracted && hasReadAnswers(requirement)
    ? [ requirement.description, "Filled in from your uploaded document. Check each answer." ]
      .filter(Boolean).join(" ")
    : requirement.description;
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
  const { form, error, states, awaitingReading, saveField, rejectEvidence, readFormAgain } =
    useSubmissionForm({ path, queue, reading, onChanged });
  // The step the submitter moved to, absent until they move: the form then says where to start
  const [ step, setStep ] = useState<number>();
  // A requirement drawn by another module's component waits for that component to load. Until then
  // it would show as something that cannot be completed here.
  const componentsReady = useRequirementComponents();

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
        <RequirementBody
          path={path}
          requirement={requirement}
          disabled={!form.editable || reading
            || (inSteps && isDocumentRequirement(requirement) && areDocumentsSent(form))}
          states={states}
          onAnswered={saveField}
          onRejectEvidence={rejectEvidence}
          queueSave={queue.enqueue}
          onChanged={readFormAgain}
        />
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
            onChanged={readFormAgain}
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
