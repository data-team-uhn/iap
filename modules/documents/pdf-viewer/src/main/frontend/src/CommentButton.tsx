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
// The Comment button the viewer offers under text selected in the document.
import type { PointerEvent } from "react";

import AddCommentOutlinedIcon from "@mui/icons-material/AddCommentOutlined";
import DriveFileRenameOutlineIcon from "@mui/icons-material/DriveFileRenameOutline";
import { Button, Stack } from "@mui/material";

import { COMMENT_BUTTON_HEIGHT } from "./pdfViewerModel";


import type { MarkSpan } from "./marksModel";
import type { SelectedText } from "./useSelectedText";

// The button, at the place `at` gives. Pressing it keeps the focus and the selection, and calls `onPress`.
// A click gives `onComment` the spans in `at`, which were read when the selection settled. PRETOTYPE: with
// `onHighlight`, a Highlight button beside it, as the actions on a highlight offer writing about it beside
// removing it.
export default function CommentButton({ at, label = "Comment", onPress, onComment, onHighlight }: {
  at: SelectedText;
  // PRETOTYPE: what the button says, where writing about a passage is called something else
  label?: string;
  onPress: () => void;
  onComment: (spans: MarkSpan[]) => void;
  onHighlight?: (spans: MarkSpan[]) => void;
}) {
  const { top, left, right } = at.place;
  const keepSelection = (event: PointerEvent) => {
    event.preventDefault();
    onPress();
  };
  const comment = (placed: boolean) => (
    <Button
      variant="contained"
      startIcon={<AddCommentOutlinedIcon />}
      onPointerDown={keepSelection}
      onClick={() => onComment(at.spans)}
      style={placed ? { top, left, right } : undefined}
      sx={{ ...placed ? { position: "absolute", zIndex: 1 } : {}, height: COMMENT_BUTTON_HEIGHT, boxShadow: 4,
        whiteSpace: "nowrap" }}
    >
      {label}
    </Button>
  );
  if (onHighlight === undefined) {
    return comment(true);
  }
  return (
    <Stack direction="row" style={{ top, left, right }}
      sx={{ position: "absolute", zIndex: 1, gap: 1, flexWrap: "wrap",
        justifyContent: right === undefined ? "flex-start" : "flex-end" }}>
      {comment(false)}
      <Button
        variant="outlined"
        color="inherit"
        startIcon={<DriveFileRenameOutlineIcon />}
        onPointerDown={keepSelection}
        onClick={() => onHighlight(at.spans)}
        sx={{ height: COMMENT_BUTTON_HEIGHT, boxShadow: 4, whiteSpace: "nowrap", bgcolor: "background.paper",
          "&:hover": { bgcolor: "background.paper" } }}
      >
        Highlight
      </Button>
    </Stack>
  );
}
