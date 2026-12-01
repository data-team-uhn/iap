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

import { useContext, useState } from "react";

import AutoFixHighOutlinedIcon from "@mui/icons-material/AutoFixHighOutlined";
import DeleteSweepOutlinedIcon from "@mui/icons-material/DeleteSweepOutlined";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";

import { ActionIcon, EventAction } from "@iap/frontend-commons/components/EventAction";
import { useNotice } from "@iap/frontend-commons/components/NoticeSnackbar";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import type { SerializedNode } from "@iap/frontend-commons/serializedNode";
import { offers, sendEvent } from "@iap/frontend-commons/workflowEvents";

import { pathOf } from "./schemaModel";
import { ReloadTree } from "./schemaTree";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// One of the two files a document requirement can have: a blank for its submitters, or the template the platform
// fills in, whose presence is what makes the document generated
interface TemplateKind {
  child: "template" | "generationTemplate";
  setEvent: string;
  removeEvent: string;
  uploadLabel: string;
  replaceLabel: string;
  removeLabel: string;
  uploaded: string;
  icon: typeof UploadFileOutlinedIcon;
  // Only a hint for the file dialog. The server checks the type
  accept?: string;
  removal: string;
}

const BLANK: TemplateKind = {
  child: "template",
  setEvent: "setTemplate",
  removeEvent: "removeTemplate",
  uploadLabel: "Upload template",
  replaceLabel: "Replace template",
  removeLabel: "Remove template",
  uploaded: "Template uploaded",
  icon: UploadFileOutlinedIcon,
  removal: "Submitters are no longer offered a blank to start from.",
};

const TO_GENERATE_FROM: TemplateKind = {
  child: "generationTemplate",
  setEvent: "setGenerationTemplate",
  removeEvent: "removeGenerationTemplate",
  uploadLabel: "Generate from a template",
  replaceLabel: "Replace the template it is generated from",
  removeLabel: "Stop generating",
  uploaded: "Template to generate from uploaded",
  icon: AutoFixHighOutlinedIcon,
  accept: `.docx,${DOCX}`,
  removal: "The document is no longer filled in from the answers: submitters provide it themselves.",
};

function TemplateActions({ node, kind }: { node: SerializedNode; kind: TemplateKind }) {
  const [ uploading, setUploading ] = useState(false);
  const doFetch = useAuthenticatedFetch();
  const reload = useContext(ReloadTree);
  const notify = useNotice();
  const present = typeof node[kind.child] === "object";
  const Icon = kind.icon;

  const upload = (file: File) => {
    const body = new FormData();
    body.append("file", file);
    setUploading(true);
    sendEvent(doFetch, pathOf(node), kind.setEvent, body)
      .then(async () => {
        notify({ title: kind.uploaded, severity: "success" });
        await reload();
      })
      .catch((error: unknown) => notify({ title: "The template was not uploaded", message: messageOf(error) }))
      .finally(() => setUploading(false));
  };

  // An input made on the spot rather than drawn: the action may be in a menu, which is gone by the time a file is
  // picked, and an input inside it would be gone with it
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file";
    if (kind.accept) {
      input.accept = kind.accept;
    }
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) {
        upload(file);
      }
    });
    input.click();
  };

  return (
    <>
      { offers(node, kind.setEvent) && (
        <ActionIcon label={present ? kind.replaceLabel : kind.uploadLabel}
          icon={<Icon fontSize="small" />} onClick={pick} disabled={uploading} loading={uploading} />
      ) }
      { present && offers(node, kind.removeEvent) && (
        <EventAction
          path={pathOf(node)}
          reload={reload}
          icon={<DeleteSweepOutlinedIcon fontSize="small" />}
          label={kind.removeLabel}
          workingLabel="Removing…"
          event={kind.removeEvent}
          // The removal replaces the file with nothing
          params={{ content: "null" }}
          color="error"
          title={kind.removeLabel}
          explanation={kind.removal}
        />
      ) }
    </>
  );
}

// Gives a document requirement of a draft its blank and its template to generate from, or takes them away, as the
// server offers
function SchemaTemplateActions({ node }: { node: SerializedNode }) {
  return (
    <>
      <TemplateActions node={node} kind={BLANK} />
      <TemplateActions node={node} kind={TO_GENERATE_FROM} />
    </>
  );
}

export default SchemaTemplateActions;
