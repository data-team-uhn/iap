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

import { Fragment, useMemo, useState } from "react";

import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InputOutlinedIcon from "@mui/icons-material/InputOutlined";
import KeyboardArrowRightIcon from "@mui/icons-material/KeyboardArrowRight";
import { Box, Chip, Collapse, IconButton, Stack, type Theme, Tooltip, Typography } from "@mui/material";
import { type SystemStyleObject } from "@mui/system";

import AppliesWhenLine from "@iap/conditions/AppliesWhenLine";
import { whenApplies } from "@iap/conditions/conditionModel";
import { useTagChoices } from "@iap/conditions/useTagChoices";
import CodePill from "@iap/frontend-commons/components/CodePill";
import EditableLine from "@iap/frontend-commons/components/EditableLine";
import { creatableOf } from "@iap/frontend-commons/fields/fieldsModel";
import { nameOf, pathOf, textOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { TOUCH_REACH } from "@iap/frontend-commons/touchTarget";
import { usePhone } from "@iap/frontend-commons/usePhone";

import { offeredOf, schemaSources } from "./conditionModel";
import { nameIfAny } from "./schemaModel";
import {
  MoveMode, MoveSpot, useMoveHighlight,
} from "./schemaMove";
import SchemaNodeActions from "./SchemaNodeActions";
import { AddAtEnd } from "./SchemaNodeCreateAction";
import { type SchemaPartChip, schemaPartTypeOf } from "./schemaPartTypes";
import { ReloadTree } from "./schemaTree";
import { EXPANDER_COLUMN, ICON_COLUMN } from "./schemaTreeLayout";
import {
  conditionOf, headingOf, indexQuestions, isQuestion, optionsOf, resourceTypeOf, partsOf,
} from "./schemaVersionTreeModel";
import { useConditionEditor } from "./useConditionEditor";
import { useOptionsFrom } from "./useOptionsFrom";
import { usePartSourceEditor } from "./usePartSourceEditor";
import { useVersionConditions, VersionConditionsContext } from "./versionConditions";

// One of a part's chips
function FactChip({ chip, open, onToggle }: { chip: SchemaPartChip; open: boolean; onToggle: () => void }) {
  if (typeof chip === "string") {
    return <Chip label={chip} size="small" variant="outlined" />;
  }
  return <Chip label={chip.label} size="small" variant="outlined" aria-expanded={open} onClick={onToggle} />;
}

interface PartCardProps {
  part: SerializedNode;
  // What holds it
  parent: SerializedNode;
  // Every part the parent holds, in order
  siblings: SerializedNode[];
}

// One requirement, section or question, with what it contains nested inside. A part holding other parts starts open,
// and any other part starts closed. When the part applies, and what it starts from, show either way. While something is
// moving, a closed part offers a place at its end, under its heading. Choosing it opens the part to show what went
// there. Opening the part shows the other places.
function PartCard({ part, parent, siblings }: PartCardProps) {
  const type = schemaPartTypeOf(resourceTypeOf(part));
  const children = partsOf(part);
  const condition = conditionOf(part);
  const { sources } = useVersionConditions();
  const when = condition && whenApplies(condition, sources);
  const conditionEditor = useConditionEditor(part, type.noun);
  const description = textOf(part, "description");
  const details = type.details?.(part) ?? null;
  const [ open, setOpen ] = useState(children.length > 0);
  const { ref, surface, content } = useMoveHighlight<HTMLLIElement>(part);
  const sourceEditor = usePartSourceEditor(part, type.noun, ref);
  const { Icon } = type;
  const phone = usePhone();
  const typeIcon = (style: SystemStyleObject<Theme>) => (
    <Tooltip title={type.label}>
      <Icon fontSize="small" titleAccess={type.label} sx={{ color: type.accent, ...style }} />
    </Tooltip>
  );
  const hasMore = Boolean(description) || details !== null || children.length > 0 || creatableOf(part).length > 0;

  return (
    <Box
      component="li"
      ref={ref}
      tabIndex={-1}
      sx={[ {
        listStyle: "none",
        mb: 1,
        bgcolor: "background.paper",
        border: 1,
        borderColor: "divider",
        borderLeft: 4,
        borderLeftColor: type.accent,
        borderRadius: 1,
        // Clips the place to move to under a closed part's heading to the card's rounded corners
        overflow: "hidden",
      }, surface ]}
    >
      <Stack direction="row" sx={{ alignItems: "flex-start", p: 1 }}>
        <Box sx={{ width: theme => theme.spacing(EXPANDER_COLUMN), flexShrink: 0 }}>
          { hasMore && (
            <IconButton
              size="small"
              sx={TOUCH_REACH}
              aria-label={`${open ? "Collapse" : "Expand"} ${headingOf(part)}`}
              aria-expanded={open}
              onClick={() => setOpen(current => !current)}
            >
              { open ? <ExpandMoreIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" /> }
            </IconButton>
          ) }
        </Box>
        <Stack direction="row" sx={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>
          { !phone && (
            <Box sx={{ width: theme => theme.spacing(ICON_COLUMN), flexShrink: 0 }}>
              {typeIcon({ mt: 0.75, ...content })}
            </Box>
          ) }
          <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0, pt: 0.5, ...content }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "baseline", flexWrap: "wrap" }}>
              <Typography sx={{ overflowWrap: "anywhere", fontWeight: type.weight }}>
                {/* On a phone, the type's icon starts the heading, and the heading's text wraps under it */}
                { phone && typeIcon({ verticalAlign: "text-bottom", mr: 0.75 }) }
                {headingOf(part)}
              </Typography>
              <CodePill name={nameOf(part)} />
            </Stack>
            { type.chips && (
              <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap" }}>
                { type.chips(part).map(chip => (
                  <FactChip key={typeof chip === "string" ? chip : chip.label} chip={chip} open={open}
                    onToggle={() => setOpen(current => !current)} />
                )) }
              </Stack>
            ) }
            { when && <AppliesWhenLine onEdit={conditionEditor.edit}>{when}</AppliesWhenLine> }
            { sourceEditor.lines.map(({ original, text }) => (
              <EditableLine key={original} Icon={InputOutlinedIcon} accent="text.secondary" surface="action.hover"
                editLabel="Change what it starts from" onEdit={sourceEditor.edit}>
                {text}
              </EditableLine>
            )) }
          </Stack>
          <Stack direction="row" sx={{ flexShrink: 0, ml: 1 }}>
            <SchemaNodeActions node={part} parent={parent} siblings={siblings} what={type.noun}
              editCondition={conditionEditor.edit}
              editSource={sourceEditor.lines.length === 0 ? sourceEditor.edit : undefined} />
            {conditionEditor.dialog}
            {sourceEditor.dialog}
          </Stack>
        </Stack>
      </Stack>
      { !open && <MoveSpot parent={part} onChoose={() => setOpen(true)} /> }
      <Collapse in={open && hasMore} unmountOnExit sx={content}>
        <Stack spacing={1} sx={{ pl: { xs: 1, sm: EXPANDER_COLUMN + 1 }, pr: 1, pb: 1 }}>
          { description && <Typography variant="description">{description}</Typography> }
          {details}
          { children.length > 0
            ? <PartList parent={part} parts={children} />
            : <MoveSpot parent={part} /> }
          <AddAtEnd parent={part} first={nameIfAny([ ...children, ...optionsOf(part) ].at(0))}
            indent={isQuestion(part) ? ICON_COLUMN : 0} />
        </Stack>
      </Collapse>
    </Box>
  );
}

interface PartListProps {
  parent: SerializedNode;
  parts: SerializedNode[];
}

// A list of parts. While something is moving, it also shows the places between and after them where it may go.
function PartList({ parent, parts }: PartListProps) {
  return (
    <Box component="ul" sx={{ m: 0, p: 0 }}>
      { parts.map(part => (
        <Fragment key={pathOf(part)}>
          <MoveSpot parent={parent} before={part} item />
          <PartCard part={part} parent={parent} siblings={parts} />
        </Fragment>
      )) }
      <MoveSpot parent={parent} item />
    </Box>
  );
}

interface SchemaVersionTreeProps {
  version: SerializedNode;
  reload: () => Promise<void>;
}

// Everything a version asks of a submission, in the order it asks it.
function SchemaVersionTree({ version, reload }: SchemaVersionTreeProps) {
  const tags = useTagChoices();
  const index = useMemo(() => indexQuestions(version), [ version ]);
  const items = useOptionsFrom(index);
  const conditions = useMemo(() => {
    const sources = schemaSources(index, tags, items);
    return { index, sources, offered: offeredOf(sources) };
  }, [ index, tags, items ]);
  const parts = partsOf(version);
  return (
    <ReloadTree value={reload}>
      <VersionConditionsContext value={conditions}>
        <MoveMode>
          <Stack spacing={1}>
            { parts.length === 0
              ? <Typography variant="placeholder">This version asks for nothing yet.</Typography>
              : <PartList parent={version} parts={parts} /> }
            <AddAtEnd parent={version} first={nameIfAny(parts.at(0))} indent={0} />
          </Stack>
        </MoveMode>
      </VersionConditionsContext>
    </ReloadTree>
  );
}

export default SchemaVersionTree;
