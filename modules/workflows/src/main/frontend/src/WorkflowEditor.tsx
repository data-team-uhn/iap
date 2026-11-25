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

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import {
  Alert,
  Button,
  DialogActions,
  DialogContent,
  DialogContentText,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { useBlocker, useNavigate } from "react-router";

import AdminScreen from "@iap/admin-console/AdminScreen";
import { useAppBarBack } from "@iap/frontend-commons/appBarSlot";
import { ActionsDisabledContext } from "@iap/frontend-commons/components/EventAction";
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
  // The homepage its workflow is stored in, which the breadcrumb trail leads back to
  homepage: WorkflowHomepage;
}

// The diagram of one workflow version, edited where the server offers to save it and viewed otherwise.
//
// The version is addressed by its repository path, carried in the URL after the console's own prefix
// (/admin/workflows/Workflows/review/v1). The page holds the identity: which version this is and what state
// it is in, and the version's actions. The canvas below holds the diagram, with the buttons that save and close
// it in its corner.
//
// Load, Save-as and New are deliberately absent: this page is opened for one version, from the page
// that manages the workflow, which is where versions are created and chosen between.
function WorkflowEditor({ path, homepage }: WorkflowEditorProps) {
  const navigate = useNavigate();
  // Use a focused, compact screen: no footer, and a back arrow in place of the breadcrumb trail.
  useWorkspacePage();
  useAppBarBack();

  const [ dirty, setDirty ] = useState(false);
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

  const {
    workflow,
    loading,
    loadError,
    reload,
  } = useWorkflow(definitionPath);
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
  // Editable where the server offers to save the diagram, which is on a draft. Anything else is read-only,
  // with an explanation.
  const editable = version !== undefined && offers(version, "save");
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

  // Saves the diagram. A refused save reports itself and offers to retry.
  // Declared rather than assigned, so the failure report can offer to call it again.
  function save(): void {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    // A field writes what is typed into it when it is left, and Ctrl+S does not leave it
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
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
          notify({
            title: "The workflow was saved, but its process has problems to fix before it can be activated.",
            message: problems.join("\n"),
            severity: "error",
          });
        } else {
          notify({ title: "The workflow was saved", severity: "success" });
        }
      })
      .catch((error: unknown) => {
        notify({
          title: `The workflow version ${label} could not be saved`,
          message: messageOf(error),
          severity: "error",
          onRetry: () => {
            if (mountedRef.current) {
              save();
            }
          },
        });
      })
      .finally(() => setSaving(false));
  }

  // Ctrl+S (Cmd+S on a Mac) saves, instead of the browser saving the page as a file
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (!saving) {
        save();
      }
    }
  });
  useEffect(() => {
    if (!editable) {
      return undefined;
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editable]);

  // Close leads to the workflow; the blocker above asks first when there are unsaved changes
  const controls = (
    <Paper elevation={2}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", p: 1 }}>
        { editable && (
          <Button variant="contained" size="small" onClick={save} disabled={saving}>
            { saving ? <CircularProgress size={20} /> : "Save" }
          </Button>
        )}
        <Button variant="outlined" size="small" onClick={() => void navigate(adminUrl(definitionPath))}>
          Close
        </Button>
        { dirty && <Typography variant="description">Unsaved changes</Typography> }
      </Stack>
    </Paper>
  );

  return (
    <AdminScreen
      heading="appBar"
      title={`Version ${label}`}
      titlePrefix={workflow?.title}
      status={(
        <>
          { version && <LifecycleChip tags={version.tags} /> }
          { dirty && <Typography variant="description">Unsaved changes</Typography> }
        </>
      )}
      description={version?.description}
      action={
        // A lifecycle change rebuilds the canvas, so it waits until the changes are saved
        workflow && version && (
          <ActionsDisabledContext value={dirty}>
            <WorkflowVersionActions version={version} workflow={workflow} reload={reloadWorkflow}
              removed={() => void navigate(adminUrl(definitionPath))} />
          </ActionsDisabledContext>
        )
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
        { version && !editable && (
          <Alert severity="info">
            Only a draft can be edited, so version {label} is read-only.
            { offers(version, "returnToDraft")
              ? " To change what it does, return it to being a draft."
              : " To change what it does, create a new draft from it." }
          </Alert>
        )}
        { /* Whether the canvas is editable is known once the workflow is read, and changing it rebuilds the canvas */ }
        { !loading && (
          <BpmnEditor
            versionPath={path}
            editable={editable}
            onDirtyChange={onDirtyChange}
            onReady={onReady}
            controls={controls}
          />
        )}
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
