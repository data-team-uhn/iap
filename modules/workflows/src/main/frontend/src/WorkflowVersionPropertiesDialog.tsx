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

import { TextField } from "@mui/material";

import FormDialog from "@iap/frontend-commons/components/FormDialog";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";

import { labelOf, type WorkflowVersionSummary } from "./workflowModel";
import { saveVersionProperties } from "./workflowWrites";

interface WorkflowVersionPropertiesDialogProps {
  version: WorkflowVersionSummary;
  onClose: () => void;
  onSaved: () => void;
}

function WorkflowVersionPropertiesDialog({ version, onClose, onSaved }: WorkflowVersionPropertiesDialogProps) {
  const [ description, setDescription ] = useState(version.description);
  const fetchUtil = useAuthenticatedFetch();

  return (
    <FormDialog
      title={`Version ${labelOf(version)} properties`}
      submitLabel="Save"
      valid
      onSubmit={() => saveVersionProperties(fetchUtil, version.path, { description: description.trim() }).then(onSaved)}
      onClose={onClose}
    >
      <TextField
        label="Description"
        multiline
        minRows={2}
        fullWidth
        value={description}
        onChange={event => setDescription(event.target.value)}
      />
    </FormDialog>
  );
}

export default WorkflowVersionPropertiesDialog;
