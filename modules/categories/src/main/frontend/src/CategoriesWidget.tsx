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

import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Chip, Collapse, IconButton, List, ListItem, Stack, Typography } from "@mui/material";

import DelayedSpinner from "@iap/frontend-commons/components/DelayedSpinner";

import CategoryLoadError from "./CategoryLoadError";
import { useCategoryTree } from "./useCategoryTree";

import type { CategoryNode } from "./categoryModel";

// One category of the summary tree: its label, whether it is retired, and a chevron that collapses
// its subtree. A leaf keeps an invisible chevron, so the labels line up. Top-level categories start
// collapsed and deeper ones open, so one click on a top-level category shows its whole subtree.
function CategoryItem({ node, depth }: { node: CategoryNode; depth: number }) {
  const [ open, setOpen ] = useState(depth > 0);
  const hasChildren = node.children.length > 0;

  return (
    <>
      <ListItem component="div" disableGutters sx={{ py: 0, pl: depth * 3 }}>
        <IconButton
          size="small"
          aria-label={open ? `Collapse ${node.label}` : `Expand ${node.label}`}
          onClick={() => setOpen(!open)}
          sx={{ mr: 0.5, visibility: hasChildren ? "visible" : "hidden" }}
        >
          { open ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" /> }
        </IconButton>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Typography variant="body2">{node.label}</Typography>
          { node.retired && <Chip size="small" color="warning" label="Retired" /> }
        </Stack>
      </ListItem>
      { hasChildren
        && (
          <Collapse in={open} timeout="auto" unmountOnExit>
            <CategoryBranch nodes={node.children} depth={depth + 1} />
          </Collapse>
        )}
    </>
  );
}

function CategoryBranch({ nodes, depth }: { nodes: CategoryNode[]; depth: number }) {
  return (
    <List component="div" dense disablePadding>
      { nodes.map(node => <CategoryItem key={node.path} node={node} depth={depth} />) }
    </List>
  );
}

// The administration dashboard widget for the categories: the whole tree, labels only, which can
// be collapsed but not edited. The widget frame's "Manage" action opens the category manager.
function CategoriesWidget() {
  const { tree, loading, loadError, reload } = useCategoryTree();

  if (loading) {
    return <DelayedSpinner size={24} label="Loading the categories" />;
  }
  if (loadError) {
    return <CategoryLoadError message={loadError} onRetry={reload} />;
  }
  if (tree.length === 0) {
    return <Typography variant="placeholder">No categories are defined yet.</Typography>;
  }

  return <CategoryBranch nodes={tree} depth={0} />;
}

export default CategoriesWidget;
