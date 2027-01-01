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

import { useCallback, type ReactNode } from "react";

import { Alert, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import AdminScreen from "@iap/admin-console/AdminScreen";
import { ActionsMenu } from "@iap/frontend-commons/components/ActionsMenu";
import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import { usePageCrumbs } from "@iap/frontend-commons/pageCrumbs";
import { descriptionOf, nameOf, pathOf, titleOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { versionLabelOf } from "@iap/frontend-commons/versionNumbers";
import TagChip from "@iap/tags/TagChip";

import FollowUpGapsNotice from "./FollowUpGapsNotice";
import { noticeOf, versionsOf } from "./schemaModel";
import SchemaVersionActions from "./SchemaVersionActions";
import SchemaVersionTree from "./SchemaVersionTree";
import { useFollowUpGaps } from "./useFollowUpGaps";
import { PartSourcesContext, usePartSources } from "./usePartSources";
import { schemaPageUrl } from "./useSchemaList";
import { useSchemaVersionTree } from "./useSchemaVersionTree";

interface SchemaVersionViewProps {
  schema: SerializedNode;
  versionName: string;
  // What the schema's own page would say about it, such as that it is retired
  pageNotices: ReactNode;
  reloadSchema: () => void;
  // The rules choosing what the version is compared with by default
  comparisonDefaults: string[];
}

// One version of a schema: where it stands, what can be done with it and changed in it, and everything it asks of
// a submission. The schema it belongs to heads the title and leads back from the breadcrumb trail.
function SchemaVersionView(
  { schema, versionName, pageNotices, reloadSchema, comparisonDefaults }: SchemaVersionViewProps,
) {
  const navigate = useNavigate();
  const schemaPage = schemaPageUrl(nameOf(schema));
  usePageCrumbs([ { path: schemaPage, label: titleOf(schema) } ]);
  const version = versionsOf(schema).find(candidate => nameOf(candidate) === versionName);
  const versionPath = `${pathOf(schema)}/${versionName}`;
  const { tree, loading, loadError, reload: reloadTree } = useSchemaVersionTree(versionPath);
  const { gaps, loadError: gapsError, reload: reloadGaps } = useFollowUpGaps(versionPath);
  const { sources, loadError: sourcesError, reload: reloadSources } = usePartSources(versionPath);
  // Any change to the version or its parts may change what a follow-up starts from
  const reloadContent = useCallback(async () => {
    await Promise.all([ reloadTree(), reloadGaps(), reloadSources() ]);
  }, [ reloadTree, reloadGaps, reloadSources ]);

  if (!version) {
    return (
      <AdminScreen title={`Version ${versionName}`} titlePrefix={titleOf(schema)}>
        <Typography>{`This schema has no version ${versionName}.`}</Typography>
      </AdminScreen>
    );
  }
  const notice = noticeOf(version);

  return (
    <AdminScreen
      title={`Version ${versionLabelOf(version)}`}
      titlePrefix={titleOf(schema)}
      status={<TagChip tags={version.tags} />}
      description={descriptionOf(version)}
      action={
        <ActionsMenu label={`Actions for version ${versionLabelOf(version)}`}>
          <SchemaVersionActions
            place="versionPage"
            version={version}
            schema={schema}
            reload={() => {
              reloadSchema();
              void reloadContent();
            }}
            removed={() => void navigate(schemaPage)}
            comparisonDefaults={comparisonDefaults}
          />
        </ActionsMenu>
      }
      disablePanel
    >
      {pageNotices}
      <Stack spacing={2}>
        { notice && (
          // A note, not an alert: the guidance stays, and a screen reader does not interrupt with it
          <Alert severity="info" role="note">{notice}</Alert>
        ) }
        { gapsError
          ? <LoadError title="What carries over to follow-ups could not be checked" message={gapsError}
            onRetry={reloadGaps} />
          : <FollowUpGapsNotice version={version} gaps={gaps} reload={reloadContent} /> }
        { sourcesError && <LoadError title="What the parts start from could not be loaded" message={sourcesError}
          onRetry={reloadSources} /> }
        { loadError && <LoadError title="The version's content could not be loaded" message={loadError}
          onRetry={reloadTree} /> }
        <LoadingOverlay open={loading} />
        { tree && (
          <PartSourcesContext value={sources}>
            <SchemaVersionTree version={tree} reload={reloadContent} />
          </PartSourcesContext>
        ) }
      </Stack>
    </AdminScreen>
  );
}

export default SchemaVersionView;
