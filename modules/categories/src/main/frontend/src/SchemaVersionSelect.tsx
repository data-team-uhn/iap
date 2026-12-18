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

import { ListSubheader, MenuItem, Stack, TextField } from "@mui/material";

import { nameOf, pathOf, tagsOf, titleOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";
import { versionLabelOf } from "@iap/frontend-commons/versionNumbers";
import { schemasOf, SCHEMAS_ROOT, versionsOf } from "@iap/schemas/schemaModel";
import TagChip from "@iap/tags/TagChip";

interface SchemaVersionSelectProps {
  // The path of the currently selected schema version, or "" for none.
  value: string;
  onChange: (path: string) => void;
}

// The schemas a category can be bound to: those with at least one version.
const bindableSchemas = (homepage: SerializedNode): SerializedNode[] =>
  schemasOf(homepage).filter(schema => versionsOf(schema).length > 0);

// A picker for the schema version a category is bound to, listing every version of every schema
// under /Schemas, grouped by schema. "None" leaves the category unbound.
function SchemaVersionSelect({ value, onChange }: SchemaVersionSelectProps) {
  // `simple` cuts each version to its own properties
  const { value: schemas = [], loading, loadError } = useNode(SCHEMAS_ROOT, "deep.simple", bindableSchemas);
  const error = loadError !== undefined;

  // A Select takes its options as one flat list, subheaders included
  const items: ReactNode[] = [
    <MenuItem key="none" value="">
      <em>None &mdash; default handling</em>
    </MenuItem>,
  ];
  schemas.forEach(schema => {
    items.push(
      <ListSubheader key={`schema-${nameOf(schema)}`}>
        <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
          <span>{titleOf(schema)}</span>
          <TagChip tags={tagsOf(schema)} category="lifecycle" />
        </Stack>
      </ListSubheader>
    );
    versionsOf(schema).forEach(version => {
      items.push(
        <MenuItem key={pathOf(version)} value={pathOf(version)}>
          <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
            <span>Version {versionLabelOf(version)}</span>
            <TagChip tags={tagsOf(version)} category="lifecycle" />
          </Stack>
        </MenuItem>
      );
    });
  });
  // A bound version the list does not hold, such as one whose schema is no longer under /Schemas,
  // stays selectable, so that the Select keeps the value
  if (value && !schemas.some(schema => versionsOf(schema).some(version => pathOf(version) === value))) {
    items.push(<MenuItem key="current" value={value}>Current binding</MenuItem>);
  }

  return (
    <TextField
      select
      fullWidth
      label="Schema version"
      value={loading ? "" : value}
      disabled={loading || error}
      onChange={event => onChange(event.target.value)}
      helperText={error
        ? "The available schemas could not be loaded"
        : "The schema (and through it the workflow) that submissions in this category will follow"}
      error={error}
    >
      {items}
    </TextField>
  );
}

export default SchemaVersionSelect;
