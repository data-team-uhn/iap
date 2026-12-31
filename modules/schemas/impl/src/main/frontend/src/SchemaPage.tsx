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

import { type ReactNode, useCallback, useMemo } from "react";

import { Alert, Stack } from "@mui/material";
import { useLocation, useNavigate } from "react-router";

import AdminScreen from "@iap/admin-console/AdminScreen";
import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import {
  tagsOf, textValuesOf, titleOf, versionNameFromRoute, type SerializedNode,
} from "@iap/frontend-commons/serializedNode";
import TagChip from "@iap/tags/TagChip";

import SchemaActions from "./SchemaActions";
import SchemaFollowUps from "./SchemaFollowUps";
import { schemaNameFromRoute } from "./schemaModel";
import SchemaVersionComparison from "./SchemaVersionComparison";
import SchemaVersionList from "./SchemaVersionList";
import SchemaVersionView from "./SchemaVersionView";
import { useSchema } from "./useSchema";

// The notices about the schema on its page and on each of its versions' pages: that it could not be reloaded,
// and that it is retired
function SchemaNotices({ schema, loadError, reload }: {
  schema: SerializedNode;
  loadError?: string;
  reload: () => Promise<void>;
}) {
  return (
    <>
      { loadError && <LoadError title="The schema could not be reloaded" message={loadError} onRetry={reload}
        sx={{ mb: 2 }} /> }
      { tagsOf(schema).includes("retired") && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This schema is retired. None of its versions accepts new submissions.
        </Alert>
      ) }
    </>
  );
}

// The page of one schema: its versions and where each stands, the follow-ups it offers, and the lifecycle actions on
// its versions and on itself. A path naming a version shows that version's page instead. With `?compare=` naming
// another version too, it shows what changed from that version to this one. The extension names the workflow
// definitions whose fields are compared, and the rules choosing what a version is compared with by default.
function SchemaPage({ extension }: { extension?: Record<string, unknown> }) {
  const { pathname, search } = useLocation();
  const versionName = versionNameFromRoute(pathname);
  const comparedWith = new URLSearchParams(search).get("compare");
  const navigate = useNavigate();
  const name = schemaNameFromRoute(pathname);
  const { schema, loading, loadError, reload } = useSchema(name);
  const reloadSchema = useCallback(() => void reload(), [ reload ]);
  // The same array while the extension is the same, so the version list does not redraw its actions
  const comparisonDefaults = useMemo(() => textValuesOf(extension?.comparisonDefaults), [ extension ]);

  if (!schema) {
    return (
      <AdminScreen title="Schema">
        <LoadingOverlay open={loading} />
        { loadError && <LoadError title="The schema could not be loaded" message={loadError} onRetry={reload} /> }
      </AdminScreen>
    );
  }

  const notices: ReactNode = <SchemaNotices schema={schema} loadError={loadError} reload={reload} />;

  if (versionName && comparedWith) {
    return (
      <SchemaVersionComparison schema={schema} names={[ comparedWith, versionName ]} pageNotices={notices}
        definitions={{
          version: textValuesOf(extension?.comparisonVersionFieldsFrom),
          part: textValuesOf(extension?.comparisonPartFieldsFrom),
          option: textValuesOf(extension?.comparisonOptionFieldsFrom),
        }} />
    );
  }

  if (versionName) {
    return (
      <SchemaVersionView schema={schema} versionName={versionName} pageNotices={notices}
        reloadSchema={reloadSchema} comparisonDefaults={comparisonDefaults} />
    );
  }

  return (
    <AdminScreen
      title={titleOf(schema)}
      status={<TagChip tags={schema.tags} />}
      description={"A draft version can change in any way. Once active, only its wording can change. Create a "
        + "new version to change anything else."}
      action={<SchemaActions schema={schema} reload={reload}
        removed={() => void navigate("/admin/schemas")} />}
      disablePanel
    >
      {notices}
      <Stack spacing={2}>
        <SchemaVersionList schema={schema} reload={reloadSchema} comparisonDefaults={comparisonDefaults} />
        <SchemaFollowUps schema={schema} reload={reload} />
      </Stack>
    </AdminScreen>
  );
}

export default SchemaPage;
