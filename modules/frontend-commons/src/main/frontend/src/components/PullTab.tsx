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

import { useEffect, useState, type ReactNode } from "react";

import { IconButton, Tooltip, type TooltipProps } from "@mui/material";

// How long, in milliseconds, the hint on a pull tab stays up, and how long after the page opens
// or the region collapses it appears
const HINT_DURATION = 3000;
const HINT_APPEAR_DELAY = 1500;
const HINT_SEEN_KEY = "iap.pullTabHintSeen";
// Whether a region has shown the hint for this page load. Several regions may open collapsed, on
// a phone, and only the first whose timer fires shows it.
let pageLoadHintClaimed = false;

const hintAlreadySeen = () => {
  try {
    return window.localStorage.getItem(HINT_SEEN_KEY) !== null;
  } catch {
    // Without storage, the hint counts as seen, so that it does not show on every visit
    return true;
  }
};

const rememberHintSeen = () => {
  try {
    window.localStorage.setItem(HINT_SEEN_KEY, "true");
  } catch {
    // Without storage, nothing is remembered
  }
};

// Whether the hint on a region's pull tab is up. It shows for a while each time the region
// collapses. It also shows once per browser, when a page opens with a region collapsed.
// `expandedMedia` is the media query under which the region is expanded. `enabled` is false
// when the region has nothing to show, and so no tab.
export function useCollapseHint(expandedMedia: string, enabled: boolean): boolean {
  const [ hint, setHint ] = useState(false);

  useEffect(() => {
    // There is no screen without a matchMedia, or with one that does not even match "all", as in
    // a test
    if (!enabled || typeof window.matchMedia !== "function" || !window.matchMedia("all").matches) {
      return;
    }
    const expanded = window.matchMedia(expandedMedia.replace(/^@media\s*/, ""));
    let pending: number | undefined;
    const flash = () => {
      setHint(true);
      pending = window.setTimeout(() => setHint(false), HINT_DURATION);
    };
    if (!expanded.matches && !pageLoadHintClaimed && !hintAlreadySeen()) {
      pending = window.setTimeout(() => {
        // The hint is claimed when the timer fires, not when it is set. An effect cancelled before
        // then, as StrictMode cancels the first, leaves the hint to the next one.
        if (!pageLoadHintClaimed) {
          pageLoadHintClaimed = true;
          rememberHintSeen();
          flash();
        }
      }, HINT_APPEAR_DELAY);
    }
    const onChange = (event: MediaQueryListEvent) => {
      window.clearTimeout(pending);
      if (event.matches) {
        setHint(false);
      } else {
        pending = window.setTimeout(flash, HINT_APPEAR_DELAY);
      }
    };
    expanded.addEventListener("change", onChange);
    return () => {
      window.clearTimeout(pending);
      expanded.removeEventListener("change", onChange);
    };
  }, [ expandedMedia, enabled ]);

  return hint;
}

interface PullTabProps {
  // The tab's accessible name, which its tooltip shows
  label: string;
  // What the tooltip says while the hint is up
  hintTitle: string;
  // Whether the hint is up, which opens the tooltip
  hint: boolean;
  // The side of the tab the tooltip shows on, towards the middle of the screen
  placement: TooltipProps["placement"];
  onClick: () => void;
  // What a guided tour knows the tab by
  tour?: string;
  // The tab's placement, visibility and shape at its edge of the screen
  sx: Record<string, unknown>;
  // The chevron, pointing the way the drawer opens
  children: ReactNode;
}

// A small half-round button at the edge of the screen, for a collapsed region. Clicking it
// opens the region's content in a drawer over the page.
function PullTab({ label, hintTitle, hint, placement, onClick, tour, sx, children }: PullTabProps) {
  // The hint opens the tooltip, so the tooltip is controlled, and hovering opens it through
  // onOpen and onClose
  const [ hover, setHover ] = useState(false);
  return (
    <Tooltip
      title={hint ? hintTitle : label}
      open={hint || hover}
      onOpen={() => setHover(true)}
      onClose={() => setHover(false)}
      placement={placement}
      arrow
    >
      <IconButton
        aria-label={label}
        onClick={onClick}
        data-tour={tour}
        size="small"
        sx={{
          position: "fixed",
          zIndex: "appBar",
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 0,
          // Pulses twice each time the tab appears. CSS restarts the animation whenever the tab
          // goes from `display: none` to shown, which is when its region collapses.
          "@keyframes iapPullTabPulse": {
            "0%, 100%": { scale: "1" },
            "50%": { scale: "1.2" },
          },
          animation: "iapPullTabPulse 0.9s ease-in-out 0.3s 2",
          "@media (prefers-reduced-motion: reduce)": { animation: "none" },
          ...sx,
        }}
      >
        {children}
      </IconButton>
    </Tooltip>
  );
}

export default PullTab;
