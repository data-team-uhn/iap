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

import { useCallback, useState } from "react";

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogContentText,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";

import ResponsiveDialog from "@iap/frontend-commons/components/ResponsiveDialog";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import { sendEvent } from "@iap/frontend-commons/workflowEvents";

import { useSchemas } from "./useSchemas";

// Where submissions live. A `create` event on it raises one.
const SUBMISSIONS_HOMEPAGE = "/Submissions";

interface NewSubmissionDialogProps {
  onClose: () => void;
  // Called with the path of the submission raised, or with an empty string when the engine created
  // nothing to open
  onCreated: (path: string) => void;
}

// Raises a submission of the schema given, by a `create` event on /Submissions, and answers with its path, or with an
// empty string when the engine created nothing to open. It is untitled until an answer names it.
export function createSubmission(doFetch: ReturnType<typeof useAuthenticatedFetch>, schemaVersion: string) {
  return sendEvent(doFetch, SUBMISSIONS_HOMEPAGE, "create", { schemaVersion }).then(created => created ?? "");
}

// Raises a submission of the kind the submitter picks among those open for submissions. It reads the schemas on
// offer when it mounts.
function NewSubmissionDialog({ onClose, onCreated }: NewSubmissionDialogProps) {
  const doFetch = useAuthenticatedFetch();
  const { choices, loading, error: loadError } = useSchemas();
  const [ selected, setSelected ] = useState("");
  const [ submitting, setSubmitting ] = useState(false);
  const [ submitError, setSubmitError ] = useState<string>();

  const submit = useCallback(() => {
    setSubmitting(true);
    setSubmitError(undefined);
    createSubmission(doFetch, selected)
      .then(onCreated)
      // A refusal carries the engine's reason, shown as it stands
      .catch((error: unknown) => setSubmitError(messageOf(error)))
      .finally(() => setSubmitting(false));
  }, [ doFetch, onCreated, selected ]);

  const empty = !loading && !loadError && choices.length === 0;

  return (
    <ResponsiveDialog title="New submission" withCloseButton open onClose={onClose}
      closeDisabled={submitting}>
      <DialogContent dividers>
        { loading && (
          <Box sx={{ display: "flex", justifyContent: "center", p: 2 }}>
            <CircularProgress aria-label="Loading the schemas" />
          </Box>
        ) }
        { loadError && <Alert severity="error">{loadError}</Alert> }
        { /* Said, since an empty dialog would look broken */ }
        { empty && (
          <DialogContentText>
            Nothing is currently open for submissions.
          </DialogContentText>
        ) }
        { choices.length > 0 && (
          <Stack spacing={2}>
            <FormControl>
              <FormLabel id="new-submission-schema">What is being submitted</FormLabel>
              <RadioGroup
                aria-labelledby="new-submission-schema"
                value={selected}
                onChange={event => {
                  setSelected(event.target.value);
                  // A refusal was about the earlier choice, so a new choice clears it
                  setSubmitError(undefined);
                }}
                sx={{ gap: 1 }}
              >
                { choices.map(choice => (
                  <FormControlLabel
                    key={choice.path}
                    value={choice.path}
                    control={<Radio />}
                    // An outlined box per choice, so a long description does not run into the next
                    // option. The radio sits at the top of its label.
                    sx={{
                      alignItems: "flex-start",
                      m: 0,
                      p: 1.5,
                      border: 1,
                      borderRadius: 1,
                      borderColor: choice.path === selected ? "primary.main" : "divider",
                    }}
                    label={
                      <>
                        <Typography component="span" sx={{ display: "block", fontWeight: "medium" }}>
                          {`${choice.title} ${choice.version}`.trim()}
                        </Typography>
                        { choice.description && (
                          <Typography component="span" variant="description"
                            sx={{ display: "block" }}>{choice.description}</Typography>
                        ) }
                      </>
                    }
                  />
                )) }
              </RadioGroup>
            </FormControl>
            { submitError && <Alert severity="error">{submitError}</Alert> }
          </Stack>
        ) }
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button
          variant="contained"
          disabled={submitting || !selected}
          onClick={submit}
        >
          Create
        </Button>
      </DialogActions>
    </ResponsiveDialog>
  );
}

export default NewSubmissionDialog;
