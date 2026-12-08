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

import type { PDFPageView, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";

// What the zoom reads while the page fits the frame's width, the name PDF.js gives that zoom
export const FIT_WIDTH = "page-width";

// How much room, in pixels, a page fitted to the width leaves on either side, for its shadow
const PAGE_MARGIN = 8;

// Scales the page shown to the frame's width, less a margin on either side. A frame spanning a phone's width
// keeps all of it for the page. PDF.js's own fit leaves either no margin or one far wider than a shadow needs.
// A frame with no width yet, being hidden, is left as it is.
export function fitToWidth(viewer: PDFViewer): void {
  const page = viewer.getPageView(viewer.currentPageNumber - 1) as PDFPageView | undefined;
  const frame = viewer.container;
  const margin = frame.dataset.edgeToEdge === undefined ? PAGE_MARGIN : 0;
  const width = frame.clientWidth - 2 * margin;
  if (page !== undefined && width > 0) {
    // The page's width at a scale of 1, which PDF.js gives only as the width at the scale it has
    viewer.currentScale = width * page.scale / page.viewport.width;
  }
}
