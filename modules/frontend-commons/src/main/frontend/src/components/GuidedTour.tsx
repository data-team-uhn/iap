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

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import TourOutlined from "@mui/icons-material/TourOutlined";
import {
  Box, Button, IconButton, Paper, Popper, Portal, Stack, Tooltip, Typography, type PopperPlacementType,
} from "@mui/material";

import { TOUCH_TARGET } from "../touchTarget";
import { useStoredSetting } from "../useStoredSetting";
import { useInActionsMenu } from "./ActionsMenu";
import { ActionIcon } from "./EventAction";

// A short guided tour of a screen: one step after another, each pointing at a zone of the screen, the rest
// dimmed, with what it is for. Shown by itself the first time the screen is ready, then only when asked again. Skipped,
// it goes straight to its last step, pointing at where to start it again, which folds away by itself.

export interface TourStep {
  // What the step points at: a CSS selector, the first match taking room on screen. A step whose target never shows
  // is passed over
  target: string;
  title: string;
  text: ReactNode;
  placement?: PopperPlacementType;
  // Done as the step comes, such as opening the panel its target is in
  before?: () => void;
}

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

// The event asking for a tour to start, with the tour's name as its detail. The tour and what starts it can be in
// different widgets, and different bundles.
const START_EVENT = "iap:tourstart";

// Starts the named tour, wherever on the page it is
export const startTour = (name: string): void => {
  window.dispatchEvent(new CustomEvent(START_EVENT, { detail: name }));
};

// Whether a tour is shown: the first time its screen is `ready`, until it is finished or skipped, and whenever it is
// started again, by `start` or by startTour
export function useTour(name: string): { open: (ready: boolean) => boolean; start: () => void; finish: () => void } {
  const [ seen, setSeen ] = useStoredSetting(`iap.tour.${name}`, false, isFlag);
  const [ replaying, setReplaying ] = useState(false);
  // Kept from one render to the next, for a page to publish the button starting it without publishing it anew
  const start = useCallback(() => setReplaying(true), []);
  useEffect(() => {
    const asked = (event: Event) => {
      if ((event as CustomEvent<unknown>).detail === name) {
        start();
      }
    };
    window.addEventListener(START_EVENT, asked);
    return () => window.removeEventListener(START_EVENT, asked);
  }, [ name, start ]);
  const finish = useCallback(() => {
    setSeen(true);
    setReplaying(false);
  }, [ setSeen ]);
  return { open: ready => replaying || (ready && !seen), start, finish };
}

// A tour's last step, pointing at the button starting it again
export const TOUR_AGAIN: TourStep = { target: "[data-tour='tour']", placement: "bottom-end",
  title: "Take the tour again", text: "Come back to this tour any time from here." };

const TOUR_LABEL = "Take the tour of this screen";

// The button starting a screen's tour again, which its last step points at. In an ActionsMenu, such as the compact
// app bar's, it is a line of the menu, which the last step cannot point at while the menu is closed.
export function TourButton({ onClick }: { onClick: () => void }) {
  const inMenu = useInActionsMenu();
  if (inMenu) {
    return <ActionIcon label={TOUR_LABEL} icon={<TourOutlined fontSize="small" />} onClick={onClick} />;
  }
  return (
    <Tooltip disableInteractive title={TOUR_LABEL}>
      <IconButton size="small" aria-label={TOUR_LABEL} onClick={onClick} data-tour="tour" sx={TOUCH_TARGET}>
        <TourOutlined fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}

const shows = (element: Element) => {
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};
const find = (selector: string) => [ ...document.querySelectorAll(selector) ].find(shows);

// How long a step waits for its target to show, as after opening the panel it is in
const PATIENCE = 1500;
// Room between a target and the edge of the light around it
const HALO = 4;
// How long the last step stays once the tour is skipped, and how long it takes to fold into its target
const LINGER = 4000;
// What the last step says once the tour is skipped, as it was never taken
const LATER = { title: "Take the tour later", text: "Start it from here whenever you like." };
const FOLD = 250;

// Where the step folds to, by the side and end of its target it lies on: the corner or edge its arrow is near
const SIDES = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
const foldOrigins = Object.fromEntries(Object.entries(SIDES).flatMap(([ placement, edge ]) => {
  const across = placement === "top" || placement === "bottom";
  return [ [ "", "center" ], [ "-start", across ? "left" : "top" ], [ "-end", across ? "right" : "bottom" ] ]
    .map(([ end, along ]) => [ `[data-popper-placement='${placement}${end}'] &`,
      { transformOrigin: across ? `${along} ${edge}` : `${edge} ${along}` } ]);
}));

interface Shown {
  index: number;
  element: Element;
  box: DOMRect;
  // The room the app's frame bars take at the window's top and bottom, which the step keeps out of
  frame: { top: number; bottom: number };
}

// The frame bars' heights, as the page layout gives them to what is inside it
const frameAround = (element: Element) => {
  const style = getComputedStyle(element);
  const read = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return { top: read("--iap-frame-top"), bottom: read("--iap-frame-bottom") };
};

// Scrolled into view clear of the frame bars, which stay over the page, rather than under them
const reveal = (element: Element, frame: Shown["frame"]) => {
  if (!(element instanceof HTMLElement)) {
    element.scrollIntoView({ block: "nearest", inline: "nearest" });
    return;
  }
  const { scrollMarginTop, scrollMarginBottom } = element.style;
  element.style.scrollMarginTop = `${String(frame.top + HALO)}px`;
  element.style.scrollMarginBottom = `${String(frame.bottom + HALO)}px`;
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
  Object.assign(element.style, { scrollMarginTop, scrollMarginBottom });
};

export function GuidedTour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  // Skipped, the tour shows only its last step, lightly, until it folds away or anything is clicked
  const [ at, setAt ] = useState({ index: 0, forward: true, skipped: false });
  const [ folding, setFolding ] = useState(false);
  const paper = useRef<HTMLDivElement>(null);
  const [ shown, setShown ] = useState<Shown>();
  const [ arrow, setArrow ] = useState<HTMLElement | null>(null);
  // The steps as last given, read when a step comes, so that steps made anew on each render do not restart it
  const latest = useRef(steps);
  useEffect(() => {
    latest.current = steps;
  }, [ steps ]);

  const close = () => {
    setAt({ index: 0, forward: true, skipped: false });
    setFolding(false);
    setShown(undefined);
    onClose();
  };
  const closing = useRef(close);
  useEffect(() => {
    closing.current = close;
  });

  // The step's target, once it shows, scrolled into view; passed over in the way the tour was going when it does not
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const step = latest.current.at(at.index);
    if (!step) {
      closing.current();
      return undefined;
    }
    step.before?.();
    const started = performance.now();
    let frame = 0;
    const look = () => {
      const element = find(step.target);
      if (element) {
        const frame = frameAround(element);
        reveal(element, frame);
        setShown({ index: at.index, element, box: element.getBoundingClientRect(), frame });
      } else if (performance.now() - started > PATIENCE) {
        setAt(({ index, forward, skipped }) => {
          if (skipped) {
            return { index: Infinity, forward, skipped };
          }
          return forward || index === 0 ? { index: index + 1, forward: true, skipped } : { index: index - 1, forward,
            skipped };
        });
      } else {
        frame = requestAnimationFrame(look);
      }
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [ open, at ]);

  // The light kept on its target as the screen moves under it
  useEffect(() => {
    if (!open || !shown) {
      return undefined;
    }
    let frame = 0;
    const follow = () => {
      const box = shown.element.getBoundingClientRect();
      if (box.x !== shown.box.x || box.y !== shown.box.y || box.width !== shown.box.width
        || box.height !== shown.box.height) {
        // Only while it is still the step shown, as the next one may have come in the same frame
        setShown(now => (now?.index === shown.index ? { ...now, box } : now));
        return;
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [ open, shown ]);

  // Keys onto the step's way on, as it comes
  const next = useRef<HTMLButtonElement>(null);
  const showing = shown?.index === at.index ? shown.index : undefined;
  useEffect(() => {
    if (showing !== undefined) {
      next.current?.focus({ preventScroll: true });
    }
  }, [ showing ]);

  // Skipped, a click anywhere else ends the tour at once, and does what it does
  useEffect(() => {
    if (!open || !at.skipped) {
      return undefined;
    }
    const elsewhere = (event: PointerEvent) => {
      if (!paper.current?.contains(event.target as Node)) {
        closing.current();
      }
    };
    window.addEventListener("pointerdown", elsewhere, true);
    return () => window.removeEventListener("pointerdown", elsewhere, true);
  }, [ open, at.skipped ]);

  // Folded into its target, it is gone
  useEffect(() => {
    if (!folding) {
      return undefined;
    }
    const gone = setTimeout(() => closing.current(), FOLD);
    return () => clearTimeout(gone);
  }, [ folding ]);

  // Esc ends the tour, and nothing under it
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closing.current();
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [ open ]);

  if (!open) {
    return null;
  }
  const current = shown?.index === at.index ? shown : undefined;
  const step = current && steps[current.index];
  const last = at.index === steps.length - 1;
  const { skipped } = at;
  // Room kept around the step, clear of the frame bars
  const clear = current
    ? { top: current.frame.top + 16, bottom: current.frame.bottom + 16, left: 16, right: 16 } : 16;
  return (
    <Portal>
      {/* Over the whole screen, taking its clicks, dark but for the light around the target, which stays on the
          last one while the next is looked for; skipped, the screen stays as it is */}
      {!skipped && (
        <Box sx={theme => ({ position: "fixed", inset: 0, zIndex: theme.zIndex.modal,
          ...shown ? {} : { bgcolor: theme.alpha(theme.palette.common.black, 0.4) } })} />
      )}
      {shown && (
        <Box sx={theme => ({ position: "fixed", pointerEvents: "none", zIndex: theme.zIndex.modal, borderRadius: 1,
          top: shown.box.y - HALO, left: shown.box.x - HALO, width: shown.box.width + 2 * HALO,
          height: shown.box.height + 2 * HALO, outline: 2, outlineColor: "primary.main",
          boxShadow: skipped ? "none" : `0 0 0 100vmax ${theme.alpha(theme.palette.common.black, 0.4)}`,
          transition: theme.transitions.create([ "top", "left", "width", "height" ]) })} />
      )}
      {current && step && (
        <Popper
          // In the tour's own layer already, its content there as soon as the step is, for its button to take the keys
          open disablePortal anchorEl={current.element} placement={step.placement ?? "bottom"}
          popperOptions={{ strategy: "fixed" }}
          sx={theme => ({ zIndex: theme.zIndex.modal + 1, maxWidth: "min(360px, calc(100vw - 32px))" })}
          modifiers={[
            { name: "offset", options: { offset: [ 0, HALO + 10 ] } },
            // Kept within the window, not within a frame its target is in, which would put it over the target
            { name: "preventOverflow", options: { padding: clear, altAxis: true, tether: false,
              boundary: document.documentElement } },
            { name: "flip", options: { padding: clear, boundary: document.documentElement } },
            { name: "arrow", enabled: Boolean(arrow), options: { element: arrow, padding: 12 } },
          ]}
        >
          <Paper
            // Raised well off what it lies over, even a white page in the light
            ref={paper} role="dialog" aria-labelledby="tour-title" elevation={24}
            sx={theme => ({ p: 2, position: "relative", border: 1, borderColor: "divider",
              // Skipped: a bar running out says it will go, held while the pointer is on it; then it folds away
              "@keyframes tourLinger": { from: { transform: "scaleX(1)" }, to: { transform: "scaleX(0)" } },
              "&:hover .tour-linger": { animationPlayState: "paused" },
              transition: theme.transitions.create([ "transform", "opacity" ], { duration: FOLD }),
              ...folding ? { transform: "scale(0.2)", opacity: 0 } : {},
              ...foldOrigins,
              // The arrow: a square turned on its corner, half of it showing beyond the edge facing the target
              "[data-popper-placement^='bottom'] & .tour-arrow": { top: -6 },
              "[data-popper-placement^='top'] & .tour-arrow": { bottom: -6 },
              "[data-popper-placement^='left'] & .tour-arrow": { right: -6 },
              "[data-popper-placement^='right'] & .tour-arrow": { left: -6 } })}
          >
            <Box ref={setArrow} className="tour-arrow" sx={{ position: "absolute", width: 12, height: 12,
              "&::before": { content: "''", position: "absolute", inset: 0, bgcolor: "background.paper",
                transform: "rotate(45deg)" } }} />
            <Typography id="tour-title" variant="subtitle1" component="h2" sx={{ fontWeight: "fontWeightBold" }}>
              {skipped ? LATER.title : step.title}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>{skipped ? LATER.text : step.text}</Typography>
            {skipped ? (
              <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 2 }}>
                <Button ref={next} size="small" variant="contained" onClick={() => setFolding(true)}>Got it</Button>
                <Box className="tour-linger" onAnimationEnd={() => setFolding(true)}
                  sx={theme => ({ position: "absolute", left: 0, right: 0, bottom: 0, height: 3,
                    bgcolor: "primary.main", borderRadius: `0 0 ${String(theme.shape.borderRadius)}px ${String(
                      theme.shape.borderRadius)}px`, transformOrigin: "left",
                    animation: `tourLinger ${String(LINGER)}ms linear forwards` })} />
              </Stack>
            ) : (
              <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 2 }}>
                <Typography variant="caption" sx={{ color: "text.secondary", flex: 1 }}>
                  {at.index + 1} of {steps.length}
                </Typography>
                {!last && (
                  <Button size="small"
                    onClick={() => setAt({ index: steps.length - 1, forward: false, skipped: true })}>
                    Skip tour
                  </Button>
                )}
                {at.index > 0 && (
                  <Button size="small" variant="outlined"
                    onClick={() => setAt({ index: at.index - 1, forward: false, skipped })}>
                    Back
                  </Button>
                )}
                <Button
                  ref={next} size="small" variant="contained"
                  onClick={() => (last ? close() : setAt({ index: at.index + 1, forward: true, skipped }))}
                >
                  {last ? "Done" : "Next"}
                </Button>
              </Stack>
            )}
          </Paper>
        </Popper>
      )}
    </Portal>
  );
}
