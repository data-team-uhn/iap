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

import AltRouteOutlinedIcon from "@mui/icons-material/AltRouteOutlined";
import InputOutlinedIcon from "@mui/icons-material/InputOutlined";

import { ActionsMenu } from "@iap/frontend-commons/components/ActionsMenu";
import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import type { SerializedNode } from "@iap/frontend-commons/serializedNode";
import { usePhone } from "@iap/frontend-commons/usePhone";

import { nameIfAny } from "./schemaModel";
import { useMoveMode } from "./schemaMove";
import { AddBelow } from "./SchemaNodeCreateAction";
import SchemaNodeDiscardAction from "./SchemaNodeDiscardAction";
import SchemaNodeEditAction from "./SchemaNodeEditAction";
import SchemaNodeMoveAction from "./SchemaNodeMoveAction";
import SchemaOptionStepActions from "./SchemaOptionStepActions";
import { headingOf, isPart, shownNameOf } from "./schemaVersionTreeModel";

interface SchemaNodeActionsProps {
  node: SerializedNode;
  // What holds it
  parent: SerializedNode;
  // Everything the parent holds of its kind, in order
  siblings: SerializedNode[];
  // What it is called in the actions' titles, such as "question"
  what: string;
  // Opens the part's condition for editing, where it can be set
  editCondition?: () => void;
  // Opens what the part starts from in a follow-up, where it can be set and the part's card does not say it already
  editSource?: () => void;
}

// What may be done to a part or an answer option where it stands: correct it, set when a part applies and what it
// starts from, add a part after it, move it, remove it. An option has no Add below, and moves one place up or down at a
// time. While a part is moving, only Move is offered. On a phone, every action but an option's steps is in a menu.
function SchemaNodeActions({ node, parent, siblings, what, editCondition, editSource }: SchemaNodeActionsProps) {
  const { moving } = useMoveMode();
  const phone = usePhone();
  const next = siblings.at(siblings.indexOf(node) + 1);
  const label = `Actions for “${shownNameOf(node)}”`;
  const edit = !moving && <SchemaNodeEditAction node={node} parent={parent} title={`Edit ${what}`} />;
  const discard = !moving && <SchemaNodeDiscardAction node={node} what={what} />;
  if (!isPart(node)) {
    const steps = !moving && <SchemaOptionStepActions option={node} question={parent} options={siblings} />;
    return phone
      ? <>{steps}<ActionsMenu label={label}>{edit}{discard}</ActionsMenu></>
      : <>{edit}{steps}{discard}</>;
  }
  return (
    <ActionsMenu label={label} inline={moving !== undefined}>
      {edit}
      { editCondition && (
        <ActionIcon label="When it applies" onClick={editCondition}
          icon={<AltRouteOutlinedIcon fontSize="small" sx={{ color: "condition.main" }} />} />
      ) }
      { editSource && (
        <ActionIcon label="What it starts from" onClick={editSource} icon={<InputOutlinedIcon fontSize="small" />} />
      ) }
      <AddBelow parent={parent} after={headingOf(node)} next={nameIfAny(next)} />
      <SchemaNodeMoveAction node={node} what={what} />
      {discard}
    </ActionsMenu>
  );
}

export default SchemaNodeActions;
