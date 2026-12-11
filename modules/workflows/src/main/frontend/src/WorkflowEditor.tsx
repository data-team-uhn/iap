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

import { useCallback, useEffect, useRef, useState } from "react";

import {
  Alert,
  Button,
  DialogActions,
  DialogContent,
  DialogContentText,
  Stack,
  Typography,
} from "@mui/material";
import { useBlocker, useNavigate } from "react-router";

import AdminScreen from "@iap/admin-console/AdminScreen";
import { useAppBarBack, useAppBarMenuNotice, useAppBarNavHidden } from "@iap/frontend-commons/appBarSlot";
import LoadError from "@iap/frontend-commons/components/LoadError";
import { useNotice } from "@iap/frontend-commons/components/NoticeSnackbar";
import { PageAction } from "@iap/frontend-commons/components/PageActions";
import ResponsiveDialog from "@iap/frontend-commons/components/ResponsiveDialog";
import { usePageCrumbs } from "@iap/frontend-commons/pageCrumbs";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import { lastSegmentOf, stringsOf } from "@iap/frontend-commons/serializedNode";
import { readNode } from "@iap/frontend-commons/useNode";
import { offers } from "@iap/frontend-commons/workflowEvents";
import { useWorkspacePage } from "@iap/frontend-commons/workspacePage";
import LifecycleChip from "@iap/tags/LifecycleChip";

import BpmnEditor, { type DiagramEditor } from "./BpmnEditor";
import { useWorkflow } from "./useWorkflow";
import { adminUrl, labelOf, type WorkflowHomepage, type WorkflowVersionSummary } from "./workflowModel";
import WorkflowVersionActions from "./WorkflowVersionActions";
import { saveDiagram } from "./workflowWrites";

interface WorkflowEditorProps {
  // The version's repository path, read out of the URL by the console (see WorkflowConsole)
  path: string;
  // The homepage its workflow is stored in, the crumb above the workflow's
  homepage: WorkflowHomepage;
  // Whether the URL asked for edit mode (the .edit suffix). Granting it is still this page's decision:
  // only a draft is editable.
  editing: boolean;
}

// The diagram of one workflow version, viewed or edited.
//
// The version is addressed by its repository path, carried in the URL after the console's own prefix
// (/admin/workflows/Workflows/review/v1), with a .edit suffix asking for the editing mode — which is a
// request rather than a grant: only a draft is editable, whatever the URL asks for. The page holds
// the identity — which version this is, what state it is in — and the buttons that save it and move
// on; the canvas below it holds the diagram.
//
// Viewing and editing are the same URL asked two ways, so each offers the way to the other: a draft
// being looked at offers Edit, and the editor saves either where it stands, on its way to the
// viewer, or on its way back to the workflow.
//
// Load, Save-as and New are deliberately absent: this page is opened for one version, from the page
// that manages the workflow, which is where versions are created and chosen between.
function WorkflowEditor({ path, homepage, editing }: WorkflowEditorProps) {
  const requestedEdit = editing;
  const navigate = useNavigate();
  // Use a focused, compact screen: no footer, no navigation links, and a back arrow in place of the breadcrumb trail.
  useWorkspacePage();
  useAppBarNavHidden();
  useAppBarBack();

  const [ dirty, setDirty ] = useState(false);
  // Where the bar is compact, saving is in its menu, and a phone has no room for the words in the heading
  useAppBarMenuNotice(dirty ? "unsaved changes" : undefined);
  // The same, readable at once: a save clears it and navigates in one go, before a render could catch up
  const dirtyRef = useRef(false);
  // How many changes the canvas has reported, so that a save can tell whether one arrived while it was out
  const changesRef = useRef(0);
  // Whether this page is still the one showing: a Retry that outlives it must neither save nor navigate
  const mountedRef = useRef(true);
  const [ saving, setSaving ] = useState(false);
  const notify = useNotice();
  // The canvas hands over the means to serialize and check what is drawn; null until it is ready, and in
  // view mode, where there is nothing to save
  const editorRef = useRef<DiagramEditor | null>(null);

  const fetchUtil = useAuthenticatedFetch();

  // The version's own row of the workflow it belongs to: the manager's listing is the one place that
  // knows a version's label and state, and this page needs both to say what is being looked at
  const definitionPath = path.slice(0, path.lastIndexOf("/"));

  const { workflow, loadError, reload } = useWorkflow(definitionPath);
  const reloadWorkflow = useCallback(() => void reload(), [ reload ]);
  // The steps above this page that its path cannot name: the homepage, and the workflow under its title
  // once it is read
  const workflowName = lastSegmentOf(definitionPath);
  usePageCrumbs([
    { path: adminUrl(homepage.path), label: homepage.title },
    { path: adminUrl(definitionPath), label: workflow?.title ?? workflowName },
  ]);

  const onReady = useCallback((editor: DiagramEditor | null) => {
    editorRef.current = editor;
  }, []);

  const onDirtyChange = useCallback((changed: boolean) => {
    if (changed) {
      changesRef.current += 1;
    }
    dirtyRef.current = changed;
    setDirty(changed);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Leaving with unsaved changes asks first. The browser's own warning covers a reload or a closed tab;
  // moving within the app unloads nothing, so the blocker below covers that.
  useEffect(() => {
    if (!dirty) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirtyRef.current && currentLocation.pathname !== nextLocation.pathname);

  const version: WorkflowVersionSummary | undefined =
    workflow?.versions.find(candidate => candidate.path === path);
  // Editable where the server offers to save the diagram, which is on a draft. Anything else opens
  // read-only, with an explanation.
  const editable = requestedEdit && version !== undefined && offers(version, "save");
  const label = version ? labelOf(version) : lastSegmentOf(path);

  // The problems the server found in the process it was just sent. The save itself succeeded, so a failed read
  // counts as no problems.
  async function readParseProblems(versionPath: string): Promise<string[]> {
    try {
      return stringsOf((await readNode(fetchUtil, versionPath, "0")).parseProblems);
    } catch (error: unknown) {
      console.error("The problems found in the saved workflow could not be read", error);
      return [];
    }
  }

  // Saves the diagram, then navigates to `destination` if one was given and the save succeeded. A
  // refused save stays on the page, reports itself, and offers to retry.
  // Declared rather than assigned, so the failure report can offer to call it again.
  function save(destination?: string): void {
    const editor = editorRef.current;
    if (!editor) {
      // Nothing to serialize, so there is nothing to save, and a save on its way somewhere still goes there
      if (destination !== undefined) {
        void navigate(destination);
      }
      return;
    }
    const changes = changesRef.current;
    setSaving(true);
    void editor.serialize()
      .then(xml => saveDiagram(fetchUtil, path, xml))
      .then(async () => {
        // A change made while the request was out is not in what was saved
        if (changesRef.current === changes) {
          dirtyRef.current = false;
          setDirty(false);
        }
        const problems = await readParseProblems(path);
        reloadWorkflow();
        if (problems.length > 0) {
          // Stays on the page: leaving would take the report away from the author
          notify({
            title: "The workflow was saved, but its process has problems to fix before it can be activated.",
            message: problems.join("\n"),
            severity: "error",
          });
        } else if (destination === undefined) {
          notify({ title: "The workflow was saved", severity: "success" });
        } else {
          // No confirmation: the page it lands on is the confirmation
          void navigate(destination);
        }
      })
      .catch((error: unknown) => {
        notify({
          title: `The workflow version ${label} could not be saved`,
          message: messageOf(error),
          severity: "error",
          onRetry: () => {
            if (mountedRef.current) {
              save(destination);
            }
          },
        });
      })
      .finally(() => setSaving(false));
  }

  return (
    <AdminScreen
      heading="appBar"
      title={`Version ${label}`}
      titlePrefix={workflow?.title ?? workflowName}
      status={[
        version && <LifecycleChip key="lifecycle" tags={version.tags} />,
        dirty && <Typography key="dirty" variant="description">Unsaved changes</Typography>,
      ]}
      description={version?.description}
      action={
        <>
          { editable && (
            <>
              <PageAction variant="contained" label="Save" loading={saving} onClick={() => save()} />
              <PageAction label="Save and view" disabled={saving} onClick={() => save(adminUrl(path))} />
              <PageAction label="Save and close" disabled={saving} onClick={() => save(adminUrl(definitionPath))} />
            </>
          )}
          { /* The version's own actions, Edit among them where saving is offered, while it is only shown */ }
          { !requestedEdit && workflow && version && (
            <WorkflowVersionActions version={version} workflow={workflow} reload={reloadWorkflow}
              removed={() => void navigate(adminUrl(definitionPath))} />
          )}
        </>
      }
    >
      <Stack spacing={2}>
        { loadError && (
          <LoadError title="This workflow version could not be loaded" message={loadError} onRetry={reload} />
        )}
        { workflow && !version && (
          <Alert severity="warning">
            This workflow has no version stored at {path}; the workflow below is whatever that path holds.
          </Alert>
        )}
        { requestedEdit && version && !editable && (
          <Alert severity="info">
            Only a draft can be edited, so version {label} is shown read-only —
            { offers(version, "returnToDraft")
              ? " to change what it does, return it to being a draft."
              : " to change what it does, create a new draft from it." }
          </Alert>
        )}
        <BpmnEditor
          versionPath={path}
          editable={editable}
          onDirtyChange={onDirtyChange}
          onReady={onReady}
        />
      </Stack>
      { blocker.state === "blocked" && (
        <ResponsiveDialog open title="Leave without saving?" width="xs" withCloseButton onClose={() => blocker.reset()}>
          <DialogContent dividers>
            <DialogContentText>
              The changes made to the workflow version {label} since it was last saved will be lost.
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => blocker.reset()}>Stay</Button>
            <Button variant="contained" color="error" onClick={() => blocker.proceed()}>Leave</Button>
          </DialogActions>
        </ResponsiveDialog>
      )}
    </AdminScreen>
  );
}

export default WorkflowEditor;
