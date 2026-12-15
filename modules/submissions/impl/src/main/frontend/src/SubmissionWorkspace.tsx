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

import { Navigate, useLocation } from "react-router";

import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import { useWorkspacePage } from "@iap/frontend-commons/workspacePage";

import { useRequirementComponents } from "./requirements";
import { parseAddress, useSubmission } from "./useSubmission";
import { useSubmissionForm } from "./useSubmissionForm";
import Workspace from "./workspace/Workspace";

// The page of one submission as a workspace: its parts down the side, one of them in the middle, and what the
// AI read for it beside that. The submitter goes through the parts in order, starting with the document the
// AI reads, and sends the submission after the last. Once it cannot be changed, the same parts are shown to
// read. An extension puts this page in place of the plain one.
function SubmissionWorkspace() {
  const { path } = parseAddress(useLocation().pathname);
  // Keyed by path, so that another submission starts afresh
  return <LoadedWorkspace key={path} path={path} />;
}

function LoadedWorkspace({ path }: { path: string }) {
  useWorkspacePage();
  const page = useSubmission(path);
  const fields = useSubmissionForm({ path, queue: page.queue, reading: page.reading, onChanged: page.readAgain });
  // A requirement drawn by another module's component waits for that component to load
  const componentsReady = useRequirementComponents();

  const error = page.error ?? fields.error;
  if (error) {
    return (
      <LoadError
        title="This submission could not be read"
        message={error}
        // Reads the submission again too
        onRetry={() => {
          fields.readFormAgain();
          return Promise.resolve();
        }}
      />
    );
  }
  // The page's address also matches the folder of all submissions, which the dashboard lists
  if (page.submission?.["sling:resourceType"] === "sub/SubmissionsHomepage") {
    return <Navigate to="/" replace />;
  }
  if (!page.submission || !fields.form || !componentsReady) {
    return <LoadingOverlay open />;
  }
  return <Workspace path={path} submission={page.submission} form={fields.form} page={page} fields={fields} />;
}

export default SubmissionWorkspace;
