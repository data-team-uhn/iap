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

import { useEffect, useRef, useState } from "react";

import { Alert, Box, Button, Stack } from "@mui/material";

import StepProgress from "@iap/frontend-commons/components/StepProgress";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { useNode } from "@iap/frontend-commons/useNode";

import { PHASE_LABEL, READING_PHASES, getActiveStep, getPhase, isWaitingForNext, type ReadingPhase } from "./readingProgress";
import {
  type ExtractionState,
  type Requirement,
  type SubmissionForm,
  describeBlock,
  readAgain,
} from "./submissionForm";

const STEPS = READING_PHASES.map(phase => PHASE_LABEL[phase]);

// How often the step shown is worked out again while the model is asked, which reports nothing
const PHASE_TICK_MILLISECONDS = 5000;

function asForm(node: Record<string, unknown>): SubmissionForm {
  const requirements = Array.isArray(node.requirements) ? node.requirements as Requirement[] : [];
  return { ...node, requirements } as SubmissionForm;
}

// How long a job has been reading the forms, counted from when the page first saw it take the reading
function useSinceReading(reading: boolean): number {
  const [ elapsed, setElapsed ] = useState(0);
  useEffect(() => {
    if (!reading) {
      return undefined;
    }
    const start = Date.now();
    const tick = () => setElapsed(Date.now() - start);
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, PHASE_TICK_MILLISECONDS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [ reading ]);
  return reading ? elapsed : 0;
}

// Where reading the uploaded documents stands, and what the submitter can do about it: read again once
// it ended. The bar stays once the reading is over, so the submitter sees that it finished, or that the
// answers are still to be read once Next is clicked. Stop is the page's own button. Shown only for a
// request whose schema reads its documents.
function ReadingBanner({ path, taken = false, reloads, onPhase, onChanged }: {
  path: string;
  // Whether the page saw a job take the running reading, which happens only after the parse ended. The
  // form is not read again while a reading runs, so the bar learns it from here.
  taken?: boolean;
  // Changes whenever the page reads the request again, so this reads the form again with it
  reloads: number;
  // Hears which step of a running reading the bar shows, and undefined while none runs
  onPhase?: (phase: ReadingPhase | undefined) => void;
  onChanged: () => void;
}) {
  const { value: form, reload } = useNode(path, "form", asForm);
  const doFetch = useAuthenticatedFetch();
  const [ error, setError ] = useState<string>();
  const [ busy, setBusy ] = useState(false);
  const readFor = useRef(reloads);
  useEffect(() => {
    if (readFor.current !== reloads) {
      readFor.current = reloads;
      void reload();
    }
  }, [ reloads, reload ]);

  const extraction: ExtractionState | undefined = form?.extraction;
  const running = extraction?.status === "running";
  const claimed = running && (taken || extraction.reading === true);
  const sinceReading = useSinceReading(claimed && extraction.step !== "checks");
  const progress = claimed ? { ...extraction, parsed: true, reading: true } : extraction;
  const phase = running && progress ? getPhase(progress, sinceReading) : undefined;
  useEffect(() => {
    onPhase?.(phase);
  }, [ phase, onPhase ]);
  useEffect(() => {
    // The parse's own reason names the daemon and its paths, so it goes to the console, not the page
    if (extraction?.detail) {
      console.info("Why the document could not be parsed:", extraction.detail);
    }
  }, [ extraction?.detail ]);

  if (!form?.readsDocuments || !extraction) {
    return null;
  }

  const act = (action: Promise<void>) => {
    setBusy(true);
    setError(undefined);
    action
      .then(onChanged, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };
  const failed = extraction.status === "failed";
  const block = running ? undefined : describeBlock(extraction);
  const message = block ?? extraction.message ?? (failed ? "The document could not be read." : undefined);
  // A document the model is sure is the wrong one gets the same answer again, so only a new request helps
  const again = form.editable && extraction.blocked !== true && (
    <Button
      size="small"
      color="inherit"
      disabled={busy}
      onClick={() => act(readAgain(doFetch, path, extraction.retryable === true))}
    >
      {failed ? "Try again" : "Read again"}
    </Button>
  );
  const severity = failed ? "error" : "info";
  return (
    <Stack spacing={1}>
      <Box sx={{ minWidth: 0 }}>
        <StepProgress
          steps={STEPS}
          activeStep={getActiveStep(progress ?? extraction, sinceReading)}
          waiting={isWaitingForNext(extraction)}
          error={failed ? message : undefined}
        />
      </Box>
      {!running && message && (
        <Alert severity={block === undefined ? severity : "warning"} action={again}>{message}</Alert>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}

export default ReadingBanner;
