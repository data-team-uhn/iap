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

import { useState, type ReactNode } from "react";

import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Drawer, useMediaQuery } from "@mui/material";

import PullTab, { useCollapseHint } from "./PullTab";

interface SideDrawerProps {
  // The side of the screen the content collapses to
  edge: "start" | "end";
  // The media query under which the content has its own place on the page, and so no tab here
  expanded: string;
  // The drawer's width, a number being in pixels
  width: number | string;
  // The pull tab's accessible name, and what its hint says
  label: string;
  hintTitle: string;
  // What a guided tour knows the pull tab by
  tour?: string;
  children: ReactNode;
}

// What a side panel becomes on a screen too narrow for it: a pull tab at the side of the screen, which opens the
// panel's content in a drawer over the page. The content is mounted only while the drawer is open.
function SideDrawer({ edge, expanded, width, label, hintTitle, tour, children }: SideDrawerProps) {
  const [ open, setOpen ] = useState(false);
  const hint = useCollapseHint(expanded, true);
  // The drawer closes once the panel shows again
  if (useMediaQuery(expanded, { noSsr: true }) && open) {
    setOpen(false);
  }

  return (
    <>
      <PullTab
        label={label}
        hintTitle={hintTitle}
        hint={hint}
        placement={edge === "start" ? "right" : "left"}
        onClick={() => setOpen(true)}
        tour={tour}
        sx={{
          [expanded]: { display: "none" },
          insetBlockStart: "50%",
          translate: "0 -50%",
          ...(edge === "start"
            ? {
              insetInlineStart: 0,
              borderInlineStartWidth: 0,
              borderStartEndRadius: "50%",
              borderEndEndRadius: "50%",
            }
            : {
              insetInlineEnd: 0,
              borderInlineEndWidth: 0,
              borderStartStartRadius: "50%",
              borderEndStartRadius: "50%",
            }),
        }}
      >
        {edge === "start" ? <ChevronRightIcon /> : <ChevronLeftIcon />}
      </PullTab>
      { /* A drawer's anchor is a physical side. MUI swaps left and right inside its RtlProvider.
           The chevrons above do not swap. */ }
      <Drawer
        anchor={edge === "start" ? "left" : "right"}
        open={open}
        onClose={() => setOpen(false)}
        sx={{ [expanded]: { display: "none" } }}
        slotProps={{ paper: { sx: { inlineSize: width } } }}
      >
        {children}
      </Drawer>
    </>
  );
}

export default SideDrawer;
