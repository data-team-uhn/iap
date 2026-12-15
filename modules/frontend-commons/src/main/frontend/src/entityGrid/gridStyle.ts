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

import { type Theme } from "@mui/material/styles";
import { type SystemStyleObject } from "@mui/system";

// The fixed heights of the header and of each row, in pixels. On a narrow screen a card is as tall as its content.
export const HEADER_HEIGHT = 36;
export const ROW_HEIGHT = 42;

// The CSS class, set as a column's `cellClassName`, of cells holding details, muted for the others to stand out
export const MUTED_CELL = "entity-grid-muted";

const RADIUS = 6;

// A thin line of the primary colour, in either colour scheme
const LINE_COLOR = "color-mix(in srgb, var(--mui-palette-primary-main) 11%, var(--mui-palette-background-paper))";

// How every entity grid looks: compact rows under a band of small muted headings. The columns can be resized at the
// lines between the headings, which show only under the pointer.
export const GRID_SX: SystemStyleObject<Theme> = {
  "& .MuiDataGrid-root": {
    "--DataGrid-rowBorderColor": LINE_COLOR,
    borderColor: LINE_COLOR,
    borderRadius: `${RADIUS}px`,
    // Nested, to win over the grid's own padding whichever stylesheet loads last
    "& .MuiDataGrid-columnHeader, & .MuiDataGrid-cell": { px: 1.5 },
  },
  "& .MuiDataGrid-columnHeaderTitle": { fontSize: "caption.fontSize", color: "text.secondary" },
  "& .MuiDataGrid-sortIcon": { fontSize: "1rem" },
  "& .MuiDataGrid-columnHeaders:not(:hover) .MuiDataGrid-columnSeparator": { color: "transparent" },
  "& .MuiDataGrid-footerContainer": { borderColor: LINE_COLOR },
  [`& .${MUTED_CELL}`]: { color: "text.secondary" },
};

// Frames the header and the rows alone, in place of the whole grid, so that a short list ends at its last row. The
// frame is drawn over the grid, which keeps its height. With no rows, it goes around the whole grid and its message.
export function frameRowsSx(rowCount: number): SystemStyleObject<Theme> {
  return {
    position: "relative",
    "& .MuiDataGrid-root": { border: "none" },
    "& .MuiDataGrid-footerContainer": { border: "none" },
    "&::after": {
      content: '""',
      position: "absolute",
      inset: 0,
      bottom: "auto",
      boxSizing: "border-box",
      height: rowCount === 0 ? "100%" : `min(100%, ${HEADER_HEIGHT + rowCount * ROW_HEIGHT + 1}px)`,
      border: `1px solid ${LINE_COLOR}`,
      borderRadius: `${RADIUS}px`,
      pointerEvents: "none",
    },
  };
}
