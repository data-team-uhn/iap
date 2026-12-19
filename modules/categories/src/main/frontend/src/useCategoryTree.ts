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

import { useCallback } from "react";

import type { PatchValue } from "@iap/frontend-commons/fields/fieldsModel";
import { useNode } from "@iap/frontend-commons/useNode";
import { patch, sendEvent } from "@iap/frontend-commons/workflowEvents";

import { parseCategoryTree } from "./categoryModel";

// The repository path of the category tree's root.
export const CATEGORIES_ROOT = "/Categories";

// The fields of a category that a save writes. `schema` is the path of the bound sch:Schema: null
// removes the binding, and undefined leaves it as it is.
export interface CategoryFields {
  label: string;
  description?: string;
  schema?: string | null;
}

// Where a move puts a category: under `parent`, or under its own parent when none is given, and
// before the sibling named `before`, or else last.
export interface Placement {
  parent?: string;
  before?: string;
}

// The patch of a create or an update event: the fields given.
const patchOf = (fields: Partial<CategoryFields>): Record<string, PatchValue> => ({
  ...fields.label !== undefined && { label: fields.label },
  ...fields.description !== undefined && { description: fields.description },
  ...fields.schema !== undefined && { schema: fields.schema },
});

// A move event's parameters: those the placement gives.
const moveParams = ({ parent, before }: Placement): Record<string, string> => ({
  ...parent && { parent },
  ...before && { before },
});

// Reads and writes the category tree. It holds the parsed tree, and every successful write reloads
// all of it. The tree then shows what the server made of the write, such as the node name it chose,
// along with other people's edits.
export function useCategoryTree() {
  // `deep` reads the whole tree, and the default `dereference` inlines each bound schema. `simple`
  // keeps an inlined schema to its own properties, without its versions. `events` lists what the user
  // may do to each category, and `order` keeps the stored order of the children.
  const {
    value: tree = [], loading, loadError, reload, doFetch,
  } = useNode(CATEGORIES_ROOT, "deep.simple.events.order", parseCategoryTree);

  // Sends a workflow event to a category, or to the tree's root, then reads the tree again.
  const sendAndReload = useCallback(async (path: string, event: string, params?: Record<string, string>) => {
    await sendEvent(doFetch, path, event, params);
    await reload();
  }, [doFetch, reload]);

  // Creates a category under the given parent. The server names it after its label.
  const create = useCallback((parentPath: string, fields: CategoryFields): Promise<void> =>
    sendAndReload(parentPath, "create", { type: "cat:Category", ...patch(patchOf(fields)) }), [sendAndReload]);

  // Updates the given fields of an existing category, and leaves the others alone.
  const update = useCallback((path: string, fields: Partial<CategoryFields>): Promise<void> =>
    sendAndReload(path, "update", patch(patchOf(fields))), [sendAndReload]);

  // Moves a category, with its subtree, to another parent or to another place among its siblings.
  const move = useCallback((path: string, placement: Placement): Promise<void> =>
    sendAndReload(path, "move", moveParams(placement)), [sendAndReload]);

  // Closes a category, and everything under it, to new submissions.
  const retire = useCallback((path: string): Promise<void> => sendAndReload(path, "retire"), [sendAndReload]);

  // Opens a category retired by itself to new submissions again.
  const reopen = useCallback((path: string): Promise<void> => sendAndReload(path, "activate"), [sendAndReload]);

  // Moves a category, with everything under it, to the archive. A refusal rejects with a RequestError
  // holding the engine's reason.
  const remove = useCallback((path: string): Promise<void> => sendAndReload(path, "delete"), [sendAndReload]);

  return {
    tree, loading, loadError, reload,
    create, update, move, retire, reopen, remove,
  };
}
