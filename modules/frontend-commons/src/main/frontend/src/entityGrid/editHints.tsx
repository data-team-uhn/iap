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

import type { ReactNode } from "react";

import EditOutlined from "@mui/icons-material/EditOutlined";
import { Box } from "@mui/material";

import type { EntityGridColumn } from "./registry";

// The class of the pencil, and of the box around a cell's content, that the grid's styles address
export const EDIT_HINT = "edit-hint";
export const EDITABLE_CONTENT = "editable-content";

// Gives every editable column a pencil in its cells. The grid decides row by row which cells can be edited, and
// marks them with a class. Its styles show the pencil in those cells only.
export function withEditHints(columns: EntityGridColumn[]): EntityGridColumn[] {
  return columns.map(column => {
    if (!column.editable) {
      return column;
    }
    const { renderCell } = column;
    return {
      ...column,
      renderCell: params => (
        <Box className={EDITABLE_CONTENT} sx={{ position: "relative", width: "100%", overflow: "hidden",
          textOverflow: "ellipsis" }}>
          {renderCell ? renderCell(params) : params.formattedValue as ReactNode}
          <Box className={EDIT_HINT}><EditOutlined /></Box>
        </Box>
      ),
    };
  });
}
