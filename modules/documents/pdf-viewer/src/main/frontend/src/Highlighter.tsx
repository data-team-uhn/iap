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
// PRETOTYPE. The highlighter: the toolbar button turning it on, and the actions a highlight offers when it is
// clicked while the highlighter is off.

import { useEffect, useRef, useState } from "react";

import AddCommentOutlinedIcon from "@mui/icons-material/AddCommentOutlined";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DriveFileRenameOutlineIcon from "@mui/icons-material/DriveFileRenameOutline";
import { Box, Button, IconButton, Stack, Tooltip } from "@mui/material";

import { getTextEnd } from "./markLayer";
import { COMMENT_BUTTON_HEIGHT, getCommentButtonPlace, type CommentButtonPlace } from "./pdfViewerModel";

import type { MarkSpan } from "./marksModel";
import type { ShownDocument } from "./usePdfView";

// The button turning the highlighter on and off. Pressed, it wears the marker's own colour, as the pen it is.
export function HighlightToggle({ on, disabled, onToggle }: {
  on: boolean;
  disabled: boolean;
  onToggle: (on: boolean) => void;
}) {
  const label = on ? "Stop highlighting" : "Highlight text in the document";
  return (
    <Tooltip title={label}>
      {/* A disabled button fires no events, so the tooltip listens on what holds it */}
      <Box component="span" sx={{ display: "inline-flex" }}>
        <IconButton
          size="medium" aria-label={label} aria-pressed={on} disabled={disabled}
          onClick={() => onToggle(!on)}
          sx={theme => (on ? {
            bgcolor: (theme.vars ?? theme).palette.highlight.highlighterCurrent,
            color: (theme.vars ?? theme).palette.highlight.highlighterMarker,
            "&:hover": { bgcolor: (theme.vars ?? theme).palette.highlight.highlighter },
          } : {})}
        >
          <DriveFileRenameOutlineIcon />
        </IconButton>
      </Box>
    </Tooltip>
  );
}

// The actions on the highlight the person clicked, under the end of its passage as the Comment button goes
// under a selection: writing about the passage, or removing the highlight. They follow the passage as the
// document scrolls or zooms, and a press anywhere outside them dismisses them, choosing neither.
export function HighlightActions({ shown, spans, onWrite, onRemove, onDismiss }: {
  shown: ShownDocument;
  spans: MarkSpan[];
  onWrite: () => void;
  onRemove: () => void;
  onDismiss: () => void;
}) {
  const [place, setPlace] = useState<CommentButtonPlace | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stop = new AbortController();
    // In the capture phase, so whatever else the press does, such as selecting another mark, comes after
    window.addEventListener("pointerdown", event => {
      if (!(event.target instanceof Node) || root.current?.contains(event.target) !== true) {
        onDismiss();
      }
    }, { signal: stop.signal, capture: true });
    return () => stop.abort();
  }, [onDismiss]);
  useEffect(() => {
    const { frame, eventBus } = shown;
    const stop = new AbortController();
    const { signal } = stop;
    const measure = () => {
      const end = getTextEnd(frame, spans);
      if (end === undefined) {
        setPlace(undefined);
        return;
      }
      const box = frame.getBoundingClientRect();
      setPlace(getCommentButtonPlace(
        { x: end.right - box.left, bottom: end.bottom - box.top },
        { width: box.width, height: box.height },
        "mouse",
      ));
    };
    measure();
    frame.addEventListener("scroll", measure, { signal, passive: true });
    eventBus.on("scalechanging", measure, { signal });
    eventBus.on("textlayerrendered", measure, { signal });
    return () => {
      stop.abort();
      setPlace(undefined);
    };
  }, [ shown, spans ]);
  if (place === undefined) {
    return null;
  }
  const { top, left, right } = place;
  return (
    <Stack ref={root} direction="row" spacing={1} style={{ top, left, right }} sx={{ position: "absolute", zIndex: 1 }}>
      <Button
        variant="contained"
        startIcon={<AddCommentOutlinedIcon />}
        onClick={onWrite}
        sx={{ height: COMMENT_BUTTON_HEIGHT, boxShadow: 4, whiteSpace: "nowrap" }}
      >
        Write about this
      </Button>
      <Button
        variant="outlined"
        color="inherit"
        startIcon={<DeleteOutlinedIcon />}
        onClick={onRemove}
        sx={{ height: COMMENT_BUTTON_HEIGHT, boxShadow: 4, whiteSpace: "nowrap", bgcolor: "background.paper",
          "&:hover": { bgcolor: "background.paper" } }}
      >
        Remove highlight
      </Button>
    </Stack>
  );
}
