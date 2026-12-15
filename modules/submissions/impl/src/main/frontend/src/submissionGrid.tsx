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

import { Link, Stack } from "@mui/material";
import { Link as RouterLink } from "react-router";

import { dateValue, dayOf } from "@iap/frontend-commons/entityGrid/columns";
import { MUTED_CELL } from "@iap/frontend-commons/entityGrid/gridStyle";
import type { PropertyFilter } from "@iap/frontend-commons/entityGrid/pagination";
import { type EntityGridColumn, registerEntityType } from "@iap/frontend-commons/entityGrid/registry";
import { type SerializedNode, isNode, textOf } from "@iap/frontend-commons/serializedNode";
import TagChip from "@iap/tags/TagChip";
import { tagValueOptions } from "@iap/tags/tagDefinitions";

// The resource type of a submission, under which the submission grid is registered
export const SUBMISSION_TYPE = "sub/Submission";

// The submissions the current user raised. The server resolves `@me`. `createdBy` is the person the
// engine acted for, while `jcr:createdBy` names the engine's service user.
export const MY_SUBMISSIONS: PropertyFilter[] = [{ name: "createdBy", value: "@me" }];

// Every submission submitted, wherever it stands since. A draft keeps its tag until it is.
export const SUBMITTED: PropertyFilter[] = [{ name: "tags", value: "draft", comparator: "<>" }];

// The text of the "Schema" cell, such as "Time off request v1": the title of the submission's `schema`,
// then the version's label. A schema served without a title is named by its node name instead. Empty
// when the `schemaVersion` reference is not dereferenced.
export function schemaLabel(schemaVersion: unknown, schema: unknown): string {
  if (!isNode(schemaVersion)) {
    return "";
  }
  const title = isNode(schema) ? textOf(schema, "title") : undefined;
  return [title ?? schemaName(schemaVersion), schemaVersion.version].filter(Boolean).join(" ");
}

// What to call a submission: its title, or, while no answer names it yet, "New" and what is being submitted, such as
// "New time off request"; "New submission" when the schema is not served with it
export function submissionTitle(submission: SerializedNode): string {
  const kind = isNode(submission.schema) ? textOf(submission.schema, "title") : undefined;
  return textOf(submission, "title") ?? (kind ? `New ${lowerFirst(kind)}` : "New submission");
}

// A word written in lower case after "New", unless it is an acronym, such as REB
const lowerFirst = (text: string) => (/^.[a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text);

// The schema's node name, read from its version's path (/Schemas/<schema>/<version>)
function schemaName(version: SerializedNode): string {
  const pathSegments = ((version["@path"] as string | undefined) ?? "").split("/");
  return pathSegments.length > 2 ? pathSegments[pathSegments.length - 2] : "";
}

// The columns of every grid of submissions. The server sorts a column by the entity property it is
// named after. On the narrow-screen card, the title and the status lead, and the schema and the
// modification day make the caption line.
const SUBMISSION_COLUMNS: EntityGridColumn[] = [
  {
    field: "title",
    headerName: "Title",
    flex: 3,
    minWidth: 160,
    cardSlot: "title",
    valueGetter: (_title, row) => submissionTitle(row),
    renderCell: params => (
      <Link
        component={RouterLink}
        to={String(params.row["@path"])}
        underline="hover"
        // The grid moves the focus through its cells
        tabIndex={params.tabIndex}
        // The row opens the submission too, and would open it twice
        onClick={event => event.stopPropagation()}
        sx={{ fontWeight: "fontWeightMedium", overflow: "hidden", textOverflow: "ellipsis",
          "&:hover": { color: "secondary.main" } }}
      >
        {submissionTitle(params.row)}
      </Link>
    ),
    cardValue: row => submissionTitle(row),
  },
  {
    field: "schemaVersion",
    headerName: "Schema",
    cellClassName: MUTED_CELL,
    flex: 1,
    minWidth: 120,
    // Computed from the referenced schema version, which the server can neither sort nor filter by
    sortable: false,
    filterable: false,
    valueGetter: (version, row) => schemaLabel(version, row.schema),
    cardSlot: "caption",
  },
  {
    field: "tags",
    headerName: "Status",
    // As wide as "Changes requested"
    width: 172,
    type: "singleSelect",
    // The lifecycle tags defined under /Tags. Filtering on one matches a submission that carries it
    // among others.
    valueOptions: tagValueOptions("lifecycle"),
    // A multi-valued property has no order to sort by
    sortable: false,
    renderCell: params => <TagChip tags={params.row.tags} category="lifecycle" />,
    cardSlot: "badge",
  },
  {
    field: "jcr:created",
    headerName: "Created",
    cellClassName: MUTED_CELL,
    width: 176,
    type: "dateTime",
    valueGetter: value => dateValue(value),
    // The modification day already dates the card
    cardSlot: "omit",
  },
  {
    field: "jcr:lastModified",
    headerName: "Last modified",
    cellClassName: MUTED_CELL,
    width: 176,
    type: "dateTime",
    valueGetter: value => dateValue(value),
    cardSlot: "caption",
    // The day alone, which fits the caption line
    cardValue: row => dayOf(row["jcr:lastModified"]),
  },
];

// What each reviewer group has approved so far, or, consulting, finished reviewing; a dash for a submission none of
// them has. A grid adds it where it tells its reader something.
export const APPROVALS_COLUMN: EntityGridColumn = {
  field: "__approvals__",
  headerName: "Approvals",
  cellClassName: MUTED_CELL,
  flex: 3,
  // As wide as "Dept. head approved"
  minWidth: 168,
  sortable: false,
  filterable: false,
  cardSlot: "row",
  renderCell: params => (
    <Stack direction="row" sx={{ alignItems: "center", height: "100%",
      "&:empty::after": { content: '"—"' } }}>
      <TagChip tags={params.row.tags} category="approval" max={1} />
    </Stack>
  ),
  cardValue: row => <TagChip tags={row.tags} category="approval" />,
};

// Who raised the submission. A grid adds it where its reader sees more than their own.
export const SUBMITTED_BY_COLUMN: EntityGridColumn = {
  field: "createdBy",
  headerName: "Submitted by",
  cellClassName: MUTED_CELL,
  flex: 1,
  minWidth: 140,
  sortable: true,
  cardSlot: "caption",
};

// Registered on import, so that a module importing anything from this file can draw an
// EntityDataGrid of submissions.
registerEntityType(SUBMISSION_TYPE, {
  homepage: "/Submissions",
  columns: SUBMISSION_COLUMNS,
  defaultSort: { field: "jcr:lastModified", sort: "desc" },
  // Each submission is viewable on its own page, at its repository path
  rowLink: row => row["@path"] as string | undefined,
});
