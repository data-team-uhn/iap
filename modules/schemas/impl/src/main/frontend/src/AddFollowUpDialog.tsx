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

import FormDialog from "@iap/frontend-commons/components/FormDialog";
import { useNotice } from "@iap/frontend-commons/components/NoticeSnackbar";
import ChoiceSearch from "@iap/frontend-commons/inputs/ChoiceSearch";
import TextInput from "@iap/frontend-commons/inputs/TextInput";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { pathOf, titleOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { sendEvent } from "@iap/frontend-commons/workflowEvents";

import { followUpSchemasFor, isOffered, whyNoneCanStart } from "./followUpModel";

interface AddFollowUpDialogProps {
  schema: SerializedNode;
  // Every schema with its versions
  schemas: SerializedNode[];
  reload: () => Promise<void>;
  onClose: () => void;
}

// Offers a kind of follow-up on a schema: what it is called, and the schema it is filed on.
function AddFollowUpDialog({ schema, schemas, reload, onClose }: AddFollowUpDialogProps) {
  const [ name, setName ] = useState<string[]>([]);
  const [ picked, setPicked ] = useState<string[]>([]);
  const doFetch = useAuthenticatedFetch();
  const notify = useNotice();
  const kind = (name.at(0) ?? "").trim();
  const taken = isOffered(schema, kind);
  const candidates = followUpSchemasFor(schema, schemas);
  const target = candidates.find(other => pathOf(other) === picked.at(0));

  return (
    <FormDialog
      title={`Add a follow-up to ${titleOf(schema)}`}
      submitLabel="Add"
      workingLabel="Adding…"
      valid={kind !== "" && !taken && target !== undefined}
      onSubmit={async () => {
        await sendEvent(doFetch, pathOf(schema), "offerFollowUp", { kind, schema: picked[0] });
        notify({ title: `${kind} is added`, severity: "success" });
        await reload();
      }}
      onClose={onClose}
    >
      <TextInput
        label="Name"
        required
        description="What submitters call it, such as Amendment."
        values={name}
        problems={taken ? [ `This schema already has a follow-up called ${kind}.` ] : []}
        onChange={setName}
      />
      <ChoiceSearch
        label="Schema"
        required
        description={(target && whyNoneCanStart(target)) ?? "The schema it is filed on."}
        values={picked}
        choices={candidates.map(other => ({ value: pathOf(other), label: titleOf(other) }))}
        onChange={setPicked}
      />
    </FormDialog>
  );
}

export default AddFollowUpDialog;
