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

// Picks an entry of the workflow vocabulary, such as the step to add after another.

import { useMemo } from "react";

import { Box } from "@mui/material";

import ChoiceTree from "@iap/frontend-commons/components/ChoiceTree";

import { iconClassOf } from "./elementIcons";
import { typeGroupOf } from "./workflowTypes";

import type { FlowNodeType } from "./workflowTypes";

export interface StepPickerProps {
  // Says what picking does, such as "Append after Review"
  label: string;
  // The entries offered
  types: readonly FlowNodeType[];
  // The entry the element means now, when picking changes an element
  current?: FlowNodeType;
  onPick: (picked: FlowNodeType) => void;
  // Called on Escape
  onClose: () => void;
}

export default function StepPicker({
  label,
  types,
  current,
  onPick,
  onClose,
}: StepPickerProps) {
  const choices = useMemo(() => [ ...types ]
    .sort((one, other) => one.label.localeCompare(other.label))
    .map(type => ({
      value: type.name,
      label: type.label,
      group: typeGroupOf(type),
      description: type.description,
      icon: <Box component="span" className={iconClassOf(type)} sx={{ fontSize: 24, lineHeight: 1 }} />,
    })), [ types ]);

  return (
    <ChoiceTree
      label={label}
      placeholder="Search by name or what it does"
      choices={choices}
      current={current?.name}
      onPick={name => {
        const picked = types.find(type => type.name === name);
        if (picked) {
          onPick(picked);
        }
      }}
      onClose={onClose}
    />
  );
}
