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

import { DialogContentText } from "@mui/material";

import FormDialog from "@iap/frontend-commons/components/FormDialog";
import ChoiceSearch from "@iap/frontend-commons/inputs/ChoiceSearch";

import type { SourceField } from "./partSourcesModel";

interface PartSourceDialogProps {
  // What the part is called, such as "question"
  what: string;
  fields: SourceField[];
  // Has the part start from another, by its path, or from nothing in the original
  onSet: (original: string, source?: string) => Promise<unknown>;
  onClose: () => void;
}

// Sets what a part starts from in each original. Only what changed is sent, one original at a time.
function PartSourceDialog({ what, fields, onSet, onClose }: PartSourceDialogProps) {
  const [ picked, setPicked ] = useState<Record<string, string>>({});
  const valueOf = ({ original, current }: SourceField) => picked[original] ?? current;
  const changed = fields.filter(field => valueOf(field) !== field.current);
  return (
    <FormDialog
      title={`What this ${what} starts from`}
      submitLabel="Save"
      workingLabel="Saving…"
      valid={changed.length > 0}
      onSubmit={async () => {
        for (const field of changed) {
          await onSet(field.original, valueOf(field) || undefined);
        }
      }}
      onClose={onClose}
    >
      <DialogContentText>
        {`A follow-up starts with what the submission it follows has for the ${what} picked here.`}
      </DialogContentText>
      { fields.map(field => (
        <ChoiceSearch
          key={field.original}
          label={field.title}
          description={field.pickable
            ? "Leave empty to start from nothing."
            : `${field.title} does not offer this follow-up, or has no active version, so nothing else can be picked.`}
          values={valueOf(field) ? [ valueOf(field) ] : []}
          choices={field.choices}
          onChange={values => setPicked(others => ({ ...others, [field.original]: values.at(0) ?? "" }))}
        />
      )) }
    </FormDialog>
  );
}

export default PartSourceDialog;
