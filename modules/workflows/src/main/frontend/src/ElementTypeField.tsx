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

// The field that says what kind of step the selected element is, and changes it to another kind it can be.

import { useMemo } from "react";

import ChoiceTreeField from "@iap/frontend-commons/components/ChoiceTreeField";
import ValueText from "@iap/frontend-commons/inputs/ValueText";

import { stepChoices } from "./StepPicker";
import { switchableEntries } from "./workflowTypes";

import type { FlowNodeType } from "./workflowTypes";

interface ElementTypeFieldProps {
  // The entry the element means
  type: FlowNodeType;
  types: readonly FlowNodeType[];
  readOnly: boolean;
  // Called with the entry the element is to mean
  onSwitch: (chosen: FlowNodeType) => void;
}

export default function ElementTypeField({
  type,
  types,
  readOnly,
  onSwitch,
}: ElementTypeFieldProps) {
  const entries = useMemo(() => switchableEntries(type, types), [ type, types ]);
  const choices = useMemo(() => stepChoices(entries), [ entries ]);

  if (readOnly || entries.length < 2) {
    return <ValueText label="Type" values={[ type.label ]} />;
  }
  return (
    <ChoiceTreeField
      label="Type"
      choices={choices}
      value={type.name}
      onPick={name => {
        const chosen = entries.find(entry => entry.name === name);
        if (chosen) {
          onSwitch(chosen);
        }
      }}
    />
  );
}
