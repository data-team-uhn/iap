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

import { Box } from "@mui/material";

import PdfViewer from "@iap/documents-pdf-viewer/PdfViewer";

import { type ProvenancePassage, parsePdfSource } from "../provenance";

const NO_PASSAGE: never[] = [];

// An uploaded document as PDF, open at the passage given. It fills the room its place on the page has, or
// opens in a dialog where there is no room for it beside the form.
function DocumentPane({ url, title, passage, inDialog = false, onClose }: {
  url: string;
  title: string;
  passage?: ProvenancePassage;
  inDialog?: boolean;
  // Absent for a document that is the part shown, which cannot be closed
  onClose?: () => void;
}) {
  const [ place, setPlace ] = useState<HTMLElement | null>(null);
  const page = passage?.source === undefined ? undefined : parsePdfSource(passage.source).page;
  const viewer = (
    <PdfViewer
      url={url}
      title={title}
      page={page}
      marks={passage ? [ { id: passage.quote, kind: "assistant", quote: passage.quote, page } ] : NO_PASSAGE}
      selectedMarkId={passage?.quote}
      container={inDialog ? undefined : place}
      onClose={onClose}
    />
  );
  if (inDialog) {
    return viewer;
  }
  return (
    <>
      {/* A height of its own on a phone, where nothing around it has one */}
      <Box ref={setPlace} sx={{ height: { xs: "75vh", md: "auto" }, flex: { md: "1 1 0" }, minHeight: { md: 0 } }} />
      {viewer}
    </>
  );
}

export default DocumentPane;
