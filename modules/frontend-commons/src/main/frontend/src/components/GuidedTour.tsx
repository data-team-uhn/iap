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

import { useEffect, useRef, useState, type ReactNode } from "react";

import { TourOutlined } from "@mui/icons-material";
import {
  Box, Button, IconButton, Paper, Popper, Portal, Stack, Tooltip, Typography, type PopperPlacementType,
} from "@mui/material";

import { useStoredSetting } from "../useStoredSetting";

// PRETOTYPE. A short guided tour of a screen: one step after another, each pointing at a zone of the screen, the rest
// dimmed, with what it is for. Shown by itself the first time the screen is ready, then only when asked again.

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

// Whether a tour is shown: the first time its screen is `ready`, until it is finished or skipped, and whenever it is
// started again
export function useTour(name: string): { open: (ready: boolean) => boolean; start: () => void; finish: () => void } {
  const [ seen, setSeen ] = useStoredSetting(`iap.tour.${name}`, false, isFlag);
  const [ replaying, setReplaying ] = useState(false);
  return {
    open: ready => replaying || (ready && !seen),
    start: () => setReplaying(true),
    finish: () => {
      setSeen(true);
      setReplaying(false);
    },
  };
}

// The button starting a screen's tour again, which its last step points at
export function TourButton({ onClick }: { onClick: () => void }) {
  return (
    <Tooltip disableInteractive title="Take the tour of this screen">
      <IconButton size="small" aria-label="Take the tour of this screen" onClick={onClick} data-tour="tour">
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

interface Shown {
  index: number;
  element: Element;
  box: DOMRect;
}

export function GuidedTour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  const [ at, setAt ] = useState({ index: 0, forward: true });
  const [ shown, setShown ] = useState<Shown>();
  const [ arrow, setArrow ] = useState<HTMLElement | null>(null);
  // The steps as last given, read when a step comes, so that steps made anew on each render do not restart it
  const latest = useRef(steps);
  useEffect(() => {
    latest.current = steps;
  }, [ steps ]);

  const close = () => {
    setAt({ index: 0, forward: true });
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
        element.scrollIntoView({ block: "nearest", inline: "nearest" });
        setShown({ index: at.index, element, box: element.getBoundingClientRect() });
      } else if (performance.now() - started > PATIENCE) {
        setAt(({ index, forward }) => (forward || index === 0 ? { index: index + 1, forward: true }
          : { index: index - 1, forward }));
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
        setShown({ ...shown, box });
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
  return (
    <Portal>
      {/* Over the whole screen, taking its clicks, dark but for the light around the target, which stays on the
          last one while the next is looked for */}
      <Box sx={theme => ({ position: "fixed", inset: 0, zIndex: theme.zIndex.modal,
        ...shown ? {} : { bgcolor: theme.alpha(theme.palette.common.black, 0.4) } })} />
      {shown && (
        <Box sx={theme => ({ position: "fixed", pointerEvents: "none", zIndex: theme.zIndex.modal, borderRadius: 1,
          top: shown.box.y - HALO, left: shown.box.x - HALO, width: shown.box.width + 2 * HALO,
          height: shown.box.height + 2 * HALO, outline: 2, outlineColor: "primary.main",
          boxShadow: `0 0 0 100vmax ${theme.alpha(theme.palette.common.black, 0.4)}`,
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
            { name: "preventOverflow", options: { padding: 16, altAxis: true, tether: false } },
            { name: "flip", options: { padding: 16 } },
            { name: "arrow", enabled: Boolean(arrow), options: { element: arrow, padding: 12 } },
          ]}
        >
          <Paper
            // Raised well off what it lies over, even a white page in the light
            role="dialog" aria-labelledby="tour-title" elevation={24}
            sx={{ p: 2, position: "relative", border: 1, borderColor: "divider",
              // The arrow: a square turned on its corner, half of it showing beyond the edge facing the target
              "[data-popper-placement^='bottom'] & .tour-arrow": { top: -6 },
              "[data-popper-placement^='top'] & .tour-arrow": { bottom: -6 },
              "[data-popper-placement^='left'] & .tour-arrow": { right: -6 },
              "[data-popper-placement^='right'] & .tour-arrow": { left: -6 } }}
          >
            <Box ref={setArrow} className="tour-arrow" sx={{ position: "absolute", width: 12, height: 12,
              "&::before": { content: "''", position: "absolute", inset: 0, bgcolor: "background.paper",
                transform: "rotate(45deg)" } }} />
            <Typography id="tour-title" variant="subtitle1" component="h2" sx={{ fontWeight: "fontWeightBold" }}>
              {step.title}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>{step.text}</Typography>
            <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 2 }}>
              <Typography variant="caption" sx={{ color: "text.secondary", flex: 1 }}>
                {at.index + 1} of {steps.length}
              </Typography>
              {!last && <Button size="small" onClick={close}>Skip tour</Button>}
              {at.index > 0 && (
                <Button size="small" variant="outlined" onClick={() => setAt({ index: at.index - 1, forward: false })}>
                  Back
                </Button>
              )}
              <Button
                ref={next} size="small" variant="contained"
                onClick={() => (last ? close() : setAt({ index: at.index + 1, forward: true }))}
              >
                {last ? "Done" : "Next"}
              </Button>
            </Stack>
          </Paper>
        </Popper>
      )}
    </Portal>
  );
}
