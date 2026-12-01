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

import { useCallback, useSyncExternalStore, type ReactNode } from "react";

import { Box, useMediaQuery, type SxProps, type Theme } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { createPortal } from "react-dom";

// A place in the app bar that the current page fills with content of its own:
// - heading: the page's title and what goes with it, after the logo
// - tools: the page's main actions, before the bar's own controls, from `md` up
export type AppBarSlotName = "heading" | "tools";

// The `window` property that holds the slots, so that the page and the bar share them, whichever bundles
// they come from
export const STORE_KEY = "__iapAppBarSlots";
const CHANGE_EVENT = "iap:appbarslotschange";

// The elements registered under each name, the latest last. A bar collapsed on a short screen renders its
// entries again, in a drawer. While the drawer is open, its slot stands in for the hidden one.
type Slots = Partial<Record<AppBarSlotName, HTMLElement[]>>;

const holder = () => window as unknown as Record<string, Slots | undefined>;

const slots = (): Slots => holder()[STORE_KEY] ?? {};

const registered = (name: AppBarSlotName): HTMLElement[] => slots()[name] ?? [];

const setSlots = (name: AppBarSlotName, elements: HTMLElement[]): void => {
  holder()[STORE_KEY] = { ...slots(), [name]: elements };
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
};

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

// The element a page's content goes into, or null when the bar has no such slot, as in a test
export const useAppBarSlot = (name: AppBarSlotName): HTMLElement | null =>
  useSyncExternalStore(subscribe, () => registered(name).at(-1) ?? null);

interface AppBarSlotProps {
  name: AppBarSlotName;
  sx?: SxProps<Theme>;
}

// For an app bar entry: an empty box that the current page fills
export function AppBarSlot({ name, sx }: AppBarSlotProps) {
  const register = useCallback((element: HTMLDivElement) => {
    setSlots(name, [ ...registered(name), element ]);
    return () => setSlots(name, registered(name).filter(other => other !== element));
  }, [ name ]);
  return <Box ref={register} sx={sx} />;
}

// For a page: shows its heading in the app bar, or in place when the bar has no heading slot.
// The children stay in the page's tree, with its state and its providers.
export function AppBarHeading({ children }: { children: ReactNode }) {
  const slot = useAppBarSlot("heading");
  return slot ? createPortal(children, slot) : children;
}

// For a page: shows its tools in the app bar from `md` up. On a narrower screen the bar leaves its room to
// the heading, and the tools stay in place.
export function AppBarTools({ children }: { children: ReactNode }) {
  const slot = useAppBarSlot("tools");
  const wide = useMediaQuery(useTheme().breakpoints.up("md"), { noSsr: true });
  return slot && wide ? createPortal(children, slot) : children;
}
