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

import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";

import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import { Box, Tooltip, type Theme } from "@mui/material";

// How far an arrow key moves the line
const STEP = 16;

// The line between two parts side by side, dragged to share the width between them. It sizes the part on
// its right, between `min` and what leaves `reserve` of the container's width to the part on its left. The
// container is measured when the drag starts. A double click calls `onReset`, if given.
export default function SplitHandle({ width, onWidth, container, min, reserve, label, onReset }: {
  width: number;
  onWidth: (width: number) => void;
  container: () => HTMLElement | null;
  min: number;
  reserve: number;
  label: string;
  onReset?: () => void;
}) {
  const start = useRef<{ x: number; width: number; max: number }>(undefined);
  // The tip would follow the pointer while it drags
  const [ dragging, setDragging ] = useState(false);
  const getMaxWidth = () => Math.max(min, (container()?.getBoundingClientRect().width ?? 0) - reserve);
  const clamp = (value: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width, max: getMaxWidth() };
    setDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };
  const drag = (event: PointerEvent<HTMLElement>) => {
    if (start.current) {
      onWidth(clamp(start.current.width + start.current.x - event.clientX, start.current.max));
    }
  };
  const stopDrag = () => {
    start.current = undefined;
    setDragging(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  const moveByKey = (event: KeyboardEvent<HTMLElement>) => {
    const by = ({ ArrowLeft: STEP, ArrowRight: -STEP } as Record<string, number | undefined>)[event.key];
    if (by !== undefined) {
      event.preventDefault();
      onWidth(clamp(width + by, getMaxWidth()));
    }
  };

  return (
    <Tooltip
      followCursor
      disableInteractive
      describeChild
      title={dragging ? "" : onReset ? "Drag to resize. Double-click to put it back" : "Drag to resize"}
    >
      <Box
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onKeyDown={moveByKey}
        onDoubleClick={onReset}
        // A wide strip catches the pointer; a faint line in it shows where it is
        sx={(theme: Theme) => ({
          width: 16, flexShrink: 0, cursor: "col-resize", touchAction: "none", position: "relative",
          "&::after": {
            content: "\"\"", position: "absolute", top: 0, bottom: 0, left: "50%", width: 3,
            transform: "translateX(-50%)", borderRadius: 1, bgcolor: "divider",
            transition: theme.transitions.create("background-color"),
          },
          "&:hover::after, &:active::after, &:focus-visible::after": { bgcolor: "primary.main" },
          "&:focus-visible": { outline: "none" },
          "& .split-grip": {
            position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 1,
            display: "flex", py: 0.25, borderRadius: 1, border: 1, borderColor: "divider",
            bgcolor: "background.paper", color: "text.secondary",
            transition: theme.transitions.create([ "color", "border-color" ]),
          },
          "&:hover .split-grip, &:active .split-grip, &:focus-visible .split-grip": {
            color: "primary.main", borderColor: "primary.main",
          },
        })}
      >
        <Box className="split-grip"><DragIndicatorIcon sx={{ fontSize: "1rem" }} /></Box>
      </Box>
    </Tooltip>
  );
}
