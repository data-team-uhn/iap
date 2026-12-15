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

import AddIcon from "@mui/icons-material/Add";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { Button } from "@mui/material";

import { useNotice } from "@iap/frontend-commons/components/NoticeSnackbar";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";

import NewSubmissionDialog, { createSubmission } from "./NewSubmissionDialog";
import { useSchemas } from "./useSchemas";

interface NewSubmissionButtonProps {
  // Called with the path of the submission raised, or with an empty string when the engine created
  // nothing to open
  onCreated: (path: string) => void;
  // The schema version every submission raised here follows, which then raises one at once; any open one if absent
  schemaVersion?: string;
  // Drawn as the way to start, "Start" and an arrow forward, named for screen readers by `name`, such as "Start a
  // study", for a page with nothing else to do yet; otherwise as "New submission" with a plus
  start?: boolean;
  name?: string;
}

// The action raising a submission. Given a schema version, or with one kind of submission open, it raises one at
// once, there being nothing to choose; otherwise the New submission dialog asks which.
function NewSubmissionButton({ onCreated, schemaVersion, start = false, name }: NewSubmissionButtonProps) {
  const doFetch = useAuthenticatedFetch();
  const notify = useNotice();
  const { choices, loading } = useSchemas();
  const [ dialogOpen, setDialogOpen ] = useState(false);
  const [ creating, setCreating ] = useState(false);

  const created = (path: string) => {
    setDialogOpen(false);
    onCreated(path);
  };

  const raise = () => {
    const chosen = schemaVersion ?? (!loading && choices.length === 1 ? choices[0].path : undefined);
    if (!chosen) {
      setDialogOpen(true);
      return;
    }
    setCreating(true);
    createSubmission(doFetch, chosen).then(created)
      .catch((error: unknown) => notify({ title: "The submission was not created", message: messageOf(error) }))
      .finally(() => setCreating(false));
  };

  return (
    <>
      { start
        ? (
          <Button variant="contained" size="large" endIcon={<ArrowForwardIcon />} disabled={creating} onClick={raise}
            aria-label={name}>
            Start
          </Button>
        )
        : (
          <Button variant="contained" size="medium" startIcon={<AddIcon />} disabled={creating} onClick={raise}>
            New submission
          </Button>
        ) }
      { /* Mounted only while open, so that each opening reads the schemas on offer again and starts
           empty */ }
      { dialogOpen && <NewSubmissionDialog onClose={() => setDialogOpen(false)} onCreated={created} /> }
    </>
  );
}

export default NewSubmissionButton;
