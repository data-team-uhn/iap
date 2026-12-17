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

// How far an arrow key moves the line, and how close to either edge it may go, as shares of the height
const STEP = 0.05;
const LEAST = 0.2;

// The line between two parts one above the other, dragged to share the height between them. `at` is the
// share the upper part takes. The container is what they share. A double click shares it evenly.
export default function RowSplit({ at, onAt, container, label }: {
  at: number;
  onAt: (at: number) => void;
  container: () => HTMLElement | null;
  label: string;
}) {
  const dragging = useRef(false);
  // The tip would follow the pointer while it drags
  const [ held, setHeld ] = useState(false);
  const clamp = (value: number) => Math.min(1 - LEAST, Math.max(LEAST, value));

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    setHeld(true);
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
  };
  const drag = (event: PointerEvent<HTMLElement>) => {
    const box = container()?.getBoundingClientRect();
    if (dragging.current && box && box.height > 0) {
      onAt(clamp((event.clientY - box.top) / box.height));
    }
  };
  const stopDrag = () => {
    dragging.current = false;
    setHeld(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  const moveByKey = (event: KeyboardEvent<HTMLElement>) => {
    const by = ({ ArrowUp: -STEP, ArrowDown: STEP } as Record<string, number | undefined>)[event.key];
    if (by !== undefined) {
      event.preventDefault();
      onAt(clamp(at + by));
    }
  };

  return (
    <Tooltip
      followCursor
      disableInteractive
      describeChild
      title={held ? "" : "Drag to resize. Double-click to share the height evenly"}
    >
      <Box
        role="separator"
        aria-orientation="horizontal"
        aria-label={label}
        aria-valuenow={Math.round(at * 100)}
        tabIndex={0}
        onPointerDown={startDrag}
        onPointerMove={drag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onKeyDown={moveByKey}
        onDoubleClick={() => onAt(0.5)}
        // A strip catches the pointer; a faint line in it shows where it is
        sx={(theme: Theme) => ({
          height: 12, flexShrink: 0, cursor: "row-resize", touchAction: "none", position: "relative",
          "&::after": {
            content: "\"\"", position: "absolute", left: 0, right: 0, top: "50%", height: 3,
            transform: "translateY(-50%)", bgcolor: "divider", transition: theme.transitions.create("background-color"),
          },
          "&:hover::after, &:active::after, &:focus-visible::after": { bgcolor: "primary.main" },
          "&:focus-visible": { outline: "none" },
          "& .split-grip": {
            position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 1,
            display: "flex", px: 0.25, borderRadius: 1, border: 1, borderColor: "divider",
            bgcolor: "background.paper", color: "text.secondary",
            transition: theme.transitions.create([ "color", "border-color" ]),
          },
          "&:hover .split-grip, &:active .split-grip, &:focus-visible .split-grip": {
            color: "primary.main", borderColor: "primary.main",
          },
        })}
      >
        <Box className="split-grip">
          <DragIndicatorIcon sx={{ fontSize: "1rem", transform: "rotate(90deg)" }} />
        </Box>
      </Box>
    </Tooltip>
  );
}
