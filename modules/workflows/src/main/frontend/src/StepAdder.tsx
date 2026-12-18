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

// The popover that picks a step or boundary event to add, opened from the context pad beside where it goes.

import { useEffect, useState } from "react";

import { ClickAwayListener, Paper, Popper, Typography } from "@mui/material";

import { businessObjectOf, nameOf } from "./moddle";
import { ATTACH_EVENT_ENTRY, PICK_STEP_ENTRY, PICK_STEP_EVENT, stepsFor } from "./stepAdditions";
import StepPicker from "./StepPicker";
import { matchFlowNodeType } from "./workflowTypes";

import type { PickStepRequest, StepAdditions, StepPlace } from "./stepAdditions";
import type { FlowNodeType } from "./workflowTypes";
import type BaseViewer from "bpmn-js/lib/BaseViewer";
import type { Element } from "bpmn-js/lib/model/Types";
import type Canvas from "diagram-js/lib/core/Canvas";

// What makes the popover out of date: the canvas moving under it, or something else being selected.
const CLOSING_EVENTS = [ "selection.changed", "canvas.viewbox.changed" ];

// The pad entries that open the popover. A click on one asks for a popover there, and must not close it again.
const OPENING_ENTRIES = [ PICK_STEP_ENTRY, ATTACH_EVENT_ENTRY ]
  .map(id => `.djs-context-pad [data-action="${id}"]`)
  .join(", ");

const opensPopover = (target: EventTarget | null): boolean =>
  target instanceof globalThis.Element && target.closest(OPENING_ENTRIES) !== null;

interface StepAdderProps {
  viewer: BaseViewer | null;
  types: readonly FlowNodeType[];
}

// An element's name, or what it is when it has none, such as "User Task".
const called = (element: Element, types: readonly FlowNodeType[]): string =>
  nameOf(element) || (matchFlowNodeType(businessObjectOf(element), types)?.label ?? "this step");

function titleOf(place: StepPlace, types: readonly FlowNodeType[]): string {
  if ("on" in place) {
    return `Attach to ${called(place.on, types)}`;
  }
  return "after" in place
    ? `Append after ${called(place.after, types)}`
    : `Insert between ${called(place.into.source as Element, types)} and ${called(place.into.target as Element, types)}`;
}

export default function StepAdder({ viewer, types }: StepAdderProps) {
  const [ request, setRequest ] = useState<PickStepRequest>();

  useEffect(() => {
    if (!viewer) {
      return undefined;
    }
    const close = () => setRequest(undefined);
    viewer.on(PICK_STEP_EVENT, setRequest);
    viewer.on(CLOSING_EVENTS, close);
    return () => {
      viewer.off(PICK_STEP_EVENT, setRequest);
      viewer.off(CLOSING_EVENTS, close);
      close();
    };
  }, [ viewer ]);

  if (!viewer || !request) {
    return null;
  }
  const { place, anchor } = request;
  const clickedAway = (event: MouseEvent | TouchEvent) => {
    if (!opensPopover(event.target)) {
      setRequest(undefined);
    }
  };
  const title = titleOf(place, types);

  return (
    <Popper
      open
      anchorEl={{ getBoundingClientRect: () => anchor }}
      placement="right-start"
      sx={{ zIndex: "modal" }}
    >
      <ClickAwayListener onClickAway={clickedAway}>
        <Paper
          elevation={8}
          sx={{ display: "flex", flexDirection: "column", width: 380, maxWidth: "90vw", maxHeight: "min(500px, 80vh)", pt: 1.5 }}
        >
          <Typography variant="subtitle1" component="h2" noWrap sx={{ px: 2, pb: 1, flex: "none" }}>{title}</Typography>
          <StepPicker
            label={title}
            types={stepsFor(place, types)}
            onPick={picked => {
              setRequest(undefined);
              viewer.get<StepAdditions>("stepAdditions").add(place, picked, types);
            }}
            onClose={() => {
              setRequest(undefined);
              viewer.get<Canvas>("canvas").focus();
            }}
          />
        </Paper>
      </ClickAwayListener>
    </Popper>
  );
}
