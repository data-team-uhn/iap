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

import type { ReactNode } from "react";

import { dateValue, dayOf } from "@iap/frontend-commons/entityGrid/columns";
import { type EntityGridColumn, registerEntityType } from "@iap/frontend-commons/entityGrid/registry";
import { RowLink } from "@iap/frontend-commons/entityGrid/RowControls";
import { nameOf, tagsOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { versionLabelOf } from "@iap/frontend-commons/versionNumbers";
import LifecycleChip from "@iap/tags/LifecycleChip";

import { SCHEMAS_ROOT } from "./schemaModel";
import { versionPageUrl } from "./useSchemaList";

export const SCHEMA_VERSION_TYPE = "sch/SchemaVersion";

// The name of the schema a version belongs to, read from the version's path
const schemaNameOf = (version: SerializedNode): string => String(version["@path"]).split("/").at(-2) ?? "";

// A version's label displayed as a link to its page
function VersionLink({ row, children }: { row: SerializedNode; children: ReactNode }) {
  return <RowLink to={versionPageUrl(schemaNameOf(row), nameOf(row))}>{children}</RowLink>;
}

// The columns of one schema's versions. By default the versions are in the order they were created. Sorted by
// label, numbers compare as numbers, so 2.0 comes before 10.0. On a phone, a version's card leads with its label
// and lifecycle tags, with its description and creation day under them.
const COLUMNS: EntityGridColumn[] = [
  {
    field: "version",
    headerName: "Version",
    width: 120,
    valueGetter: (_value, row) => versionLabelOf(row),
    sortComparator: (one: string, other: string) => one.localeCompare(other, undefined, { numeric: true }),
    renderCell: params => <VersionLink row={params.row}>{versionLabelOf(params.row)}</VersionLink>,
    cardSlot: "title",
    cardValue: row => <VersionLink row={row}>{`Version ${versionLabelOf(row)}`}</VersionLink>,
  },
  {
    field: "state",
    headerName: "State",
    width: 130,
    sortable: false,
    filterable: false,
    renderCell: params => <LifecycleChip tags={tagsOf(params.row)} />,
    cardSlot: "badge",
  },
  { field: "description", headerName: "Description", flex: 2, minWidth: 180, cardSlot: "caption" },
  {
    field: "jcr:created",
    headerName: "Created",
    width: 170,
    type: "dateTime",
    valueGetter: value => dateValue(value),
    cardSlot: "caption",
    cardValue: row => dayOf(row["jcr:created"]),
  },
];

// Registered at import, so any grid importing this module can list versions
registerEntityType(SCHEMA_VERSION_TYPE, {
  homepage: SCHEMAS_ROOT,
  columns: COLUMNS,
  defaultSort: { field: "jcr:created", sort: "asc" },
  rowLink: row => versionPageUrl(schemaNameOf(row), nameOf(row)),
});
