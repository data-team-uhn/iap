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

import AddCircleOutlinedIcon from "@mui/icons-material/AddCircleOutlined";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";
import {
  Chip,
  Collapse,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";

import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";
import { TOUCH_TARGET } from "@iap/frontend-commons/touchTarget";
import { offers } from "@iap/frontend-commons/workflowEvents";

import type { CategoryNode } from "./categoryModel";

// Which way a row moves among its siblings.
export type MoveDirection = "up" | "down";

// The operations a row of the category tree can start. One set serves every row.
export interface CategoryActions {
  onEdit: (node: CategoryNode) => void;
  onAddChild: (node: CategoryNode) => void;
  onDelete: (node: CategoryNode) => void;
  onToggleRetired: (node: CategoryNode) => void;
  // `before` names the sibling the category goes before; undefined puts it last. `direction` is the
  // same move as the user asked for it.
  onReorder: (node: CategoryNode, before: string | undefined, direction: MoveDirection) => void;
}

interface CategoryTreeProps {
  nodes: CategoryNode[];
  actions: CategoryActions;
  depth?: number;
}

interface CategoryTreeItemProps {
  node: CategoryNode;
  actions: CategoryActions;
  depth: number;
  // Move the row among its siblings; undefined for the first row, and for the last
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

// One row of the category tree: the category's label, retirement and schema binding, its actions,
// and its subcategories, which collapse. Each row is an outlined card. The indentation comes from
// the nested lists, not from the row. An action is enabled only where the category's workflows
// accept its event.
function CategoryTreeItem({ node, actions, depth, onMoveUp, onMoveDown }: CategoryTreeItemProps) {
  const [ open, setOpen ] = useState(true);
  const hasChildren = node.children.length > 0;
  const inheritedRetirement = node.retired && !node.retiredHere;
  const retirement = node.retired ? "activate" : "retire";

  return (
    <>
      <ListItem
        sx={{
          pl: 1,
          pr: 32,
          mb: 1,
          bgcolor: "background.paper",
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
        }}
        secondaryAction={
          <Stack direction="row" spacing={0.5}>
            <Tooltip title="Move up">
              <span>
                <IconButton size="small" sx={TOUCH_TARGET} aria-label={`Move ${node.label} up`}
                  disabled={!onMoveUp || !offers(node, "move")} onClick={onMoveUp}>
                  <ArrowUpwardIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Move down">
              <span>
                <IconButton size="small" sx={TOUCH_TARGET} aria-label={`Move ${node.label} down`}
                  disabled={!onMoveDown || !offers(node, "move")} onClick={onMoveDown}>
                  <ArrowDownwardIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Add subcategory">
              <span>
                <IconButton size="small" sx={TOUCH_TARGET} color="primary" aria-label={`Add subcategory to ${node.label}`}
                  disabled={!offers(node, "create")} onClick={() => actions.onAddChild(node)}>
                  <AddCircleOutlinedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Edit">
              <span>
                <IconButton size="small" sx={TOUCH_TARGET} aria-label={`Edit ${node.label}`}
                  disabled={!offers(node, "update")} onClick={() => actions.onEdit(node)}>
                  <EditOutlinedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={inheritedRetirement
              ? "Retired by a parent category. Reopen that one to reopen this."
              : node.retired
                ? "Reopen: allow new submissions again"
                : "Retire: keep existing submissions, but allow no new ones"}>
              <span>
                <IconButton size="small" sx={TOUCH_TARGET} color={node.retired ? "default" : "warning"}
                  aria-label={`${node.retired ? "Reopen" : "Retire"} ${node.label}`}
                  disabled={!offers(node, retirement)}
                  onClick={() => actions.onToggleRetired(node)}>
                  { node.retired
                    ? <UnarchiveOutlinedIcon fontSize="small" />
                    : <ArchiveOutlinedIcon fontSize="small" /> }
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={hasChildren ? "Delete or move its subcategories first" : "Delete"}>
              <span>
                <IconButton size="small" sx={TOUCH_TARGET} color="error" aria-label={`Delete ${node.label}`}
                  disabled={hasChildren || !offers(node, "delete")} onClick={() => actions.onDelete(node)}>
                  <DeleteOutlinedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        }
      >
        <IconButton
          size="small"
          aria-label={open ? `Collapse ${node.label}` : `Expand ${node.label}`}
          onClick={() => setOpen(!open)}
          sx={{ ...TOUCH_TARGET, mr: 1, visibility: hasChildren ? "visible" : "hidden" }}
        >
          { open ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" /> }
        </IconButton>
        <ListItemText
          sx={node.retired ? { opacity: 0.6 } : undefined}
          primary={
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography component="span">{node.label}</Typography>
              { node.retired
                && (
                  <Chip
                    size="small"
                    color="warning"
                    label={inheritedRetirement ? "Retired by a parent" : "Retired"}
                  />
                )}
              { node.schemaVersion
                && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`Schema: ${node.schemaVersion.schemaName ?? "?"} v${node.schemaVersion.version ?? "?"}`}
                  />
                )}
            </Stack>
          }
          secondary={node.description}
          slotProps={{
            secondary: {
              sx: getCutShortStyle(2),
            },
          }}
        />
      </ListItem>
      { hasChildren
        && (
          <Collapse in={open} timeout="auto" unmountOnExit>
            <CategoryTree nodes={node.children} actions={actions} depth={depth + 1} />
          </Collapse>
        )}
    </>
  );
}

// The sibling to place the category at `index` before, to move it down one place: the one after its
// next sibling, since placing it before its next sibling would leave it where it is. Undefined puts
// it last.
const placeBelow = (nodes: CategoryNode[], index: number): string | undefined => nodes.at(index + 2)?.name;

// A list of categories, each with its subcategories under it. The move actions are built here,
// where the siblings' names are known. A nested list indents with a logical property, so the
// indentation mirrors in a right-to-left language.
function CategoryTree({ nodes, actions, depth = 0 }: CategoryTreeProps) {
  return (
    <List disablePadding sx={depth > 0 ? { paddingInlineStart: 4 } : undefined}>
      { nodes.map((node, index) => (
        <CategoryTreeItem
          key={node.path}
          node={node}
          actions={actions}
          depth={depth}
          onMoveUp={index > 0
            ? () => actions.onReorder(node, nodes[index - 1].name, "up")
            : undefined}
          onMoveDown={index < nodes.length - 1
            ? () => actions.onReorder(node, placeBelow(nodes, index), "down")
            : undefined}
        />
      ))}
    </List>
  );
}

export default CategoryTree;
