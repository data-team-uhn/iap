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

import { useMemo } from "react";

import { Stack, Typography } from "@mui/material";

import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";
import type { EntityGridColumn } from "@iap/frontend-commons/entityGrid/registry";
import { usePersona } from "@iap/ui-extension/personas";

import { APPROVALS_COLUMN, SUBMISSION_TYPE, SUBMITTED_BY_COLUMN } from "./submissionGrid";
import { getText, getTexts, type WidgetExtension } from "./widgetExtension";

// The columns the page adds to the grid's own, by the names the extension calls them
const ADDED_COLUMNS: Record<string, EntityGridColumn | undefined> = {
  approvals: APPROVALS_COLUMN,
  submittedBy: SUBMITTED_BY_COLUMN,
};

// What the window leaves between the page's frame bars and above its footer, less the heading and the space around
// the page
const HEIGHT = "max(400px, calc(100dvh - var(--iap-frame-top, 0px) - var(--iap-frame-bottom, 0px)"
  + " - var(--iap-page-bottom, 0px) - 106px))";

// The page of every submission the person may read, searched, filtered and sorted. The server leaves out the rest, so
// each persona sees its own. The extension may set:
// - `ext:name`: the heading, "Submissions" if absent.
// - `ext:columns`: the columns shown, in their order: the grid's own (`title`, `schemaVersion`, `tags`, `jcr:created`,
//   `jcr:lastModified`) and `approvals`, which always shows, and `submittedBy`. All but `submittedBy` if absent.
// - `ext:submittedByPersonas`: the personas shown `submittedBy`, such as those who see more than their own
//   submissions. Every persona if absent.
function SubmissionsView({ extension }: { extension?: WidgetExtension }) {
  const persona = usePersona();
  const { shownColumns, extraColumns } = useMemo(() => {
    const named = getTexts(extension, "ext:columns");
    const hidesSubmitter = getTexts(extension, "ext:submittedByPersonas")?.includes(persona) === false;
    const shown = named?.filter(name => name !== "submittedBy" || !hidesSubmitter);
    return {
      shownColumns: shown?.map(name => ADDED_COLUMNS[name]?.field ?? name),
      extraColumns: shown?.includes("submittedBy") ? [ APPROVALS_COLUMN, SUBMITTED_BY_COLUMN ] : [ APPROVALS_COLUMN ],
    };
  }, [ extension, persona ]);
  return (
    <Stack spacing={2}>
      <Typography variant="pageTitle">{getText(extension, "ext:name") ?? "Submissions"}</Typography>
      <EntityDataGrid
        entityType={SUBMISSION_TYPE}
        shownColumns={shownColumns}
        extraColumns={extraColumns}
        height={HEIGHT}
        autoPageSize
        searchLabel="Search submissions"
        emptyMessage="No submissions"
        noResultsMessage="No matching submissions"
      />
    </Stack>
  );
}

export default SubmissionsView;
