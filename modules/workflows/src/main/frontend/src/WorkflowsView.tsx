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

import AddIcon from "@mui/icons-material/Add";
import { CircularProgress, Stack, Tab, Tabs, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import AdminScreen from "@iap/admin-console/AdminScreen";
import LoadError from "@iap/frontend-commons/components/LoadError";
import { PageAction } from "@iap/frontend-commons/components/PageActions";
import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";

import NewWorkflowDialog from "./NewWorkflowDialog";
import { useWorkflowHomepages } from "./useWorkflowHomepages";
import { WORKFLOW_TYPE } from "./workflowGrid";
import { adminUrl } from "./workflowModel";

// The "Workflows" administrative tool: every workflow this instance can see, in the shared
// administration chrome (routed at /admin/workflows, see the extension node under
// Extensions/Admin/Views). Picking one opens the page that manages it and its versions.
//
// Which tab is open is in the URL — /admin/workflows/SystemWorkflows — so that the homepage a
// workflow is stored in is a page of its own rather than a segment of its URL that leads nowhere.
//
// The homepages workflows live in are discovered rather than assumed — a deployment holding the
// platform's own under /SystemWorkflows, or another location's mirrored locally, has more than one —
// and each gets its own grid, one at a time, behind a tab bearing its name. One grid per homepage
// keeps every listing a plain query over one tree, so a page of workflows always says where its
// workflows are stored, and only the tab being looked at is fetched.
interface WorkflowsViewProps {
  // The homepage the URL named (e.g. /admin/workflows/SystemWorkflows).
  // Absent at /admin/workflows itself, which opens on whichever homepage was discovered first.
  homepage?: string;
}

function WorkflowsView({ homepage: opened }: WorkflowsViewProps) {
  const { homepages, loading, loadError, retry } = useWorkflowHomepages();
  const [ creating, setCreating ] = useState(false);
  const navigate = useNavigate();

  // A workflow just created opens on its own page, where its one draft version is listed, ready to be
  // edited, and where every version after it is made
  const openNewWorkflow = (workflowPath: string): void => {
    setCreating(false);
    void navigate(adminUrl(workflowPath));
  };

  // Creating needs somewhere to create in: the action waits for the discovery like the grids do,
  // and stays out of reach if it turned up nowhere this user may store a workflow
  const action = (
    <PageAction
      variant="contained"
      icon={<AddIcon />}
      label="New workflow"
      onClick={() => setCreating(true)}
      disabled={loading || homepages.length === 0}
    />
  );

  // A lone homepage is the page's own subject: a single tab would name what the heading already says
  const several = homepages.length > 1;
  // Resolved against the homepages actually discovered, not just trusted. Read from the URL rather
  // than held in state, so there's one answer instead of two that could disagree.
  const listed = homepages.some(homepage => homepage.path === opened) ? opened : homepages[0]?.path;

  return (
    <AdminScreen title="Workflows" action={action}>
      { loading
        ? <CircularProgress size={24} sx={{ display: "block", mx: "auto", my: 2 }} />
        : homepages.length === 0
          ? (
            <Typography variant="placeholder">
              There is nowhere you can read workflows from.
            </Typography>
          )
          : (
            <Stack spacing={2}>
              { /* The default homepage is listed meanwhile, so what failed is said above it */ }
              { loadError && (
                <LoadError title="The workflow homepages could not be listed" message={loadError} onRetry={retry} />
              )}
              { several && (
                <Tabs
                  value={listed}
                  // The tab is in the URL, so switching tabs is a navigation: what is open can
                  // then be linked to, gone back from, and read by the breadcrumbs above
                  onChange={(_event, picked: string) => void navigate(adminUrl(picked))}
                  variant="scrollable"
                  scrollButtons="auto"
                  aria-label="Where workflows are stored"
                >
                  { homepages.map(homepage => (
                    <Tab key={homepage.path} value={homepage.path} label={homepage.title} />
                  )) }
                </Tabs>
              )}
              { listed !== undefined && (
                <EntityDataGrid
                  // Keyed by homepage so that switching tabs starts the listing over — the page,
                  // the sort and the search belong to the tree being listed, not to the page
                  key={listed}
                  entityType={WORKFLOW_TYPE}
                  homepage={listed}
                  pageSize={10}
                  height={600}
                  emptyMessage={several ? "No workflows are stored here yet" : "No workflows are defined yet"}
                  noResultsMessage="No matching workflows"
                />
              )}
            </Stack>
          )}
      { creating && (
        <NewWorkflowDialog
          homepages={homepages}
          // Default to creating a new workflow based on the selected homepage tab
          preselected={listed}
          onClose={() => setCreating(false)}
          onCreated={openNewWorkflow}
        />
      )}
    </AdminScreen>
  );
}

export default WorkflowsView;
