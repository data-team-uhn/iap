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

import { MenuItem, Stack, TextField, Typography } from "@mui/material";

import { pathOf, titleOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";
import { versionLabelOf } from "@iap/frontend-commons/versionNumbers";
import { schemasOf, SCHEMAS_ROOT, versionsOf } from "@iap/schemas/schemaModel";

interface SchemaSelectProps {
  // The path of the currently selected schema, or "" for none.
  value: string;
  onChange: (path: string) => void;
}

// The schemas a category can be bound to: those taking new submissions. The schemas listing leaves
// out retired schemas and every version but the active one, so a schema with a version left has an
// active version.
const bindableSchemas = (homepage: SerializedNode): SerializedNode[] =>
  schemasOf(homepage).filter(schema => versionsOf(schema).length > 0);

// A picker for the schema a category is bound to. Each entry names the active version, which a
// submission filed now would follow. "None" leaves the category unbound.
function SchemaSelect({ value, onChange }: SchemaSelectProps) {
  // `simple` cuts each version to its own properties
  const { value: schemas = [], loading, loadError } = useNode(SCHEMAS_ROOT, "deep.simple", bindableSchemas);
  const error = loadError !== undefined;

  const items = [
    <MenuItem key="none" value="">
      <em>None &mdash; default handling</em>
    </MenuItem>,
    ...schemas.map(schema => (
      <MenuItem key={pathOf(schema)} value={pathOf(schema)}>
        <Stack direction="row" sx={{ gap: 1, alignItems: "baseline" }}>
          <span>{titleOf(schema)}</span>
          <Typography variant="description">Version {versionLabelOf(versionsOf(schema)[0])} is active</Typography>
        </Stack>
      </MenuItem>
    )),
  ];
  // A bound schema the list does not hold, such as a retired one, stays selectable, so that the
  // Select keeps the value
  if (value && !schemas.some(schema => pathOf(schema) === value)) {
    items.push(<MenuItem key="current" value={value}>Current binding</MenuItem>);
  }

  return (
    <TextField
      select
      fullWidth
      label="Schema"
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

export default SchemaSelect;
