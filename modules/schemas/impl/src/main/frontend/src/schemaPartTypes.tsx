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

import type { ComponentType, ReactNode } from "react";

import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import ExtensionOutlinedIcon from "@mui/icons-material/ExtensionOutlined";
import HelpOutlineOutlinedIcon from "@mui/icons-material/HelpOutlineOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import ViewAgendaOutlinedIcon from "@mui/icons-material/ViewAgendaOutlined";
import { Box, Stack, Typography, type SvgIconProps } from "@mui/material";

import CodePill from "@iap/frontend-commons/components/CodePill";
import { nameOf, textOf, textValuesOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";

import { useMoveHighlight } from "./schemaMove";
import SchemaNodeActions from "./SchemaNodeActions";
import { ICON_COLUMN } from "./schemaTreeLayout";
import {
  answerCountOf, boundsOf, dataTypeOf, optionLabelOf, optionsOf, QUESTION_TYPE,
} from "./schemaVersionTreeModel";

// A fact shown as a chip: a plain label, or one that opens and closes the part's details
export type SchemaPartChip = string | { label: string };

// How one type of schema part is shown: what it is called, its icon and accent, the facts worth seeing
// at a glance, and what else it says once opened. A type with no entry here is shown under its resource
// type, with a generic icon.
export interface SchemaPartType {
  label: string;
  // What a sentence calls a part of the type, such as "question"
  noun: string;
  Icon: ComponentType<SvgIconProps>;
  // A palette key, for the card's edge and its icon
  accent: string;
  // How much its heading stands out, so that what holds reads above what it holds
  weight?: "fontWeightMedium" | "fontWeightBold";
  chips?: (part: SerializedNode) => SchemaPartChip[];
  // What else it says, or null when there is nothing more
  details?: (part: SerializedNode) => ReactNode;
}

function Detail({ children }: { children: string }) {
  return <Typography variant="description">{children}</Typography>;
}

// What an option says: what the submitter reads, and what an answer stores when it differs
function OptionText({ option }: { option: SerializedNode }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "baseline", flexWrap: "wrap" }}>
      <span>{optionLabelOf(option)}</span>
      { option.label !== undefined && option.label !== option.value && <CodePill name={String(option.value)} /> }
    </Stack>
  );
}

interface OptionRowProps {
  option: SerializedNode;
  // The question it is an option of
  question: SerializedNode;
  // All of the question's options, in order
  options: SerializedNode[];
}

// One of a question's options in its details, with what may be done to it
function OptionRow({ option, question, options }: OptionRowProps) {
  const { ref, surface, content } = useMoveHighlight<HTMLLIElement>(option);
  const description = textOf(option, "description");
  return (
    <Typography
      component="li"
      variant="body2"
      ref={ref}
      tabIndex={-1}
      // One row of the list's grid, so that every row's actions stand in the same column
      sx={[ { display: "grid", gridTemplateColumns: "subgrid", alignItems: "center", columnGap: 1 }, surface ]}
    >
      <Box sx={{ minWidth: 0, ...content }}>
        <OptionText option={option} />
        { description && <Typography variant="description">{description}</Typography> }
      </Box>
      <Stack direction="row">
        <SchemaNodeActions node={option} parent={question} siblings={options} what="option" />
      </Stack>
    </Typography>
  );
}

// A question's options in its details. Each option shows its description, and its actions in one column after the
// widest option.
function OptionList({ options, question }: { options: SerializedNode[]; question: SerializedNode }) {
  return (
    <Box
      component="ul"
      // Lined up with the question's heading, on a wide screen
      sx={{ mx: 0, my: 1, p: 0, pl: { sm: ICON_COLUMN }, display: "grid", rowGap: 1.5,
        gridTemplateColumns: "minmax(0, max-content) max-content",
        // Every row spans the grid. The grid's row gap alone spaces them.
        "& > li": { gridColumn: "1 / -1", my: 0 } }}
    >
      { options.map(option => (
        <OptionRow key={nameOf(option)} option={option} question={question} options={options} />
      )) }
    </Box>
  );
}

function questionDetails(part: SerializedNode): ReactNode {
  const options = optionsOf(part);
  const bounds = boundsOf(part);
  const pattern = textOf(part, "pattern");
  const optionsFrom = textOf(part, "optionsFrom");
  const limitedTo = textOf(part, "limitedTo");
  if (options.length === 0 && !bounds && !pattern && !optionsFrom && !limitedTo) {
    return null;
  }
  return (
    <>
      { options.length > 0 && <OptionList options={options} question={part} /> }
      { optionsFrom && <Detail>{`The options are the items under ${optionsFrom}.`}</Detail> }
      { limitedTo && <Detail>{`Of the options ${limitedTo} also offers, only those its answer picked are offered.`}</Detail> }
      { bounds && <Detail>{`${bounds}.`}</Detail> }
      { pattern && <Detail>{`Must match ${pattern}.`}</Detail> }
      { pattern && textOf(part, "patternMessage") && (
        <Detail>{`Otherwise the submitter reads “${textOf(part, "patternMessage")}”.`}</Detail>
      ) }
    </>
  );
}

function documentDetails(part: SerializedNode): ReactNode {
  const types = textValuesOf(part.acceptedFileTypes);
  return types.length > 0 ? <Detail>{`Accepts ${types.join(", ")}.`}</Detail> : null;
}

function approvalDetails(part: SerializedNode): ReactNode {
  const group = textOf(part, "approverGroup");
  return <Detail>{group ? `Approved by ${group}.` : "No approver group is set."}</Detail>;
}

function questionChips(part: SerializedNode): SchemaPartChip[] {
  const options = optionsOf(part);
  const displayMode = textOf(part, "displayMode");
  return [
    dataTypeOf(part),
    ...displayMode ? [ `Shown as ${displayMode}` ] : [],
    ...answerCountOf(part),
    ...options.length > 0 ? [ { label: options.length === 1 ? "1 option" : `${options.length} options` } ] : [],
  ];
}

const documentChips = (part: SerializedNode): string[] => [
  part.required === false ? "Optional" : "Required",
  ...typeof part.template === "object" ? [ "Template provided" ] : [],
];

const PART_TYPES: Record<string, Omit<SchemaPartType, "noun">> = {
  "sch/FormRequirement": {
    label: "Form", Icon: AssignmentOutlinedIcon, accent: "text.disabled", weight: "fontWeightBold",
  },
  "sch/DocumentRequirement": {
    label: "Document", Icon: DescriptionOutlinedIcon, accent: "info.main", weight: "fontWeightBold",
    chips: documentChips, details: documentDetails,
  },
  "sch/ApprovalRequirement": {
    label: "Approval", Icon: HowToRegOutlinedIcon, accent: "success.main", weight: "fontWeightBold",
    details: approvalDetails,
  },
  "sch/Section": {
    label: "Section", Icon: ViewAgendaOutlinedIcon, accent: "divider", weight: "fontWeightMedium",
  },
  [QUESTION_TYPE]: {
    label: "Question", Icon: HelpOutlineOutlinedIcon, accent: "primary.main", chips: questionChips,
    details: questionDetails,
  },
};

export function schemaPartTypeOf(resourceType: string): SchemaPartType {
  if (!(resourceType in PART_TYPES)) {
    return { label: resourceType, noun: "part", Icon: ExtensionOutlinedIcon, accent: "warning.main" };
  }
  const type = PART_TYPES[resourceType];
  return { ...type, noun: type.label.toLowerCase() };
}
