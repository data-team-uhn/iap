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

import DriveFileRenameOutlineIcon from "@mui/icons-material/DriveFileRenameOutline";

import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import FieldsDialog from "@iap/frontend-commons/fields/FieldsDialog";
import { fieldsOf } from "@iap/frontend-commons/fields/fieldsModel";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { pathOf } from "@iap/frontend-commons/serializedNode";
import { versionLabelOf } from "@iap/frontend-commons/versionNumbers";
import { offers, patch, sendEvent } from "@iap/frontend-commons/workflowEvents";


import type { SchemaVersionActionProps } from "./SchemaVersionActions";

// Edits whichever of a version's label, description and workflow can still change
function SchemaVersionDetailsAction({ version, reload }: SchemaVersionActionProps) {
  const [ editing, setEditing ] = useState(false);
  const doFetch = useAuthenticatedFetch();
  if (!offers(version, "update") || fieldsOf(version).length === 0) {
    return null;
  }
  return (
    <>
      <ActionIcon label="Edit details" icon={<DriveFileRenameOutlineIcon fontSize="small" />}
        onClick={() => setEditing(true)} />
      { editing && (
        <FieldsDialog
          title={`Details of version ${versionLabelOf(version)}`}
          node={version}
          onSave={async changes => {
            await sendEvent(doFetch, pathOf(version), "update", patch(changes));
            reload();
          }}
          onClose={() => setEditing(false)}
        />
      ) }
    </>
  );
}

export default SchemaVersionDetailsAction;
