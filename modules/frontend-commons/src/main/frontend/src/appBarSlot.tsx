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

import { use, useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { Box, MenuList, useMediaQuery, type SxProps, type Theme } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { createPortal } from "react-dom";

import { ActionsMenuContext, MenuLines, type InMenu } from "./components/ActionsMenu";

// A place in the app bar that the current page fills:
// - heading: the page's title and what goes with it, after the logo
// - search: the page's search field, at the start of the bar's end section
// - tools: the page's actions that stay in the bar, before the bar's own controls
// - menu: the page's other actions while the bar is compact, in its hamburger menu
export type AppBarSlotName = "heading" | "search" | "tools" | "menu";

// The `window` property that holds the slots, so that the page and the bar share them, whichever bundles
// they come from
export const STORE_KEY = "__iapAppBarSlots";
const CHANGE_EVENT = "iap:appbarslotschange";

// A slot's element, and the menu it is in
interface Slot {
  element: HTMLElement;
  menu: InMenu | null;
}

// The slots registered under each name, the latest last. A bar collapsed on a short screen renders its
// entries again, in a drawer. While the drawer is open, its slot stands in for the hidden one. Kept beside the slots
// are the counts of pages that ask for a compact bar or for no navigation, and the other requests, the latest last.
interface Store extends Requests {
  slots: Partial<Record<AppBarSlotName, Slot[]>>;
  compactPages: number;
  navHiddenPages: number;
}

interface Requests {
  // The back arrows pages ask for
  backs: AppBarBack[];
  // The app bar entries that draw the back arrow
  backArrows: symbol[];
  // What pages want noticed in the hamburger menu
  menuNotices: { text: string }[];
}

// A back arrow in place of the logo
export interface AppBarBack {
  // Where it leads, such as "/admin/workflows"; the nearest breadcrumb by default
  to?: string;
  // Names it, such as "Back to the workflows"
  label?: string;
}

const holder = () => window as unknown as Record<string, Store | undefined>;

const store = (): Store => holder()[STORE_KEY] ??
  { slots: {}, compactPages: 0, navHiddenPages: 0, backs: [], backArrows: [], menuNotices: [] };

const update = (change: Partial<Store>): void => {
  holder()[STORE_KEY] = { ...store(), ...change };
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
};

const registered = (name: AppBarSlotName): Slot[] => store().slots[name] ?? [];

const setSlots = (name: AppBarSlotName, slots: Slot[]): void =>
  update({ slots: { ...store().slots, [name]: slots } });

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

// Adds a request to its list, and returns what takes it out again
const ask = <K extends keyof Requests>(list: K, request: Requests[K][number]): (() => void) => {
  const change = (requests: Requests[keyof Requests][number][]) => update({ [list]: requests });
  change([ ...store()[list], request ]);
  return () => change(store()[list].filter(other => other !== request));
};

const useSlot = (name: AppBarSlotName): Slot | null =>
  useSyncExternalStore(subscribe, () => registered(name).at(-1) ?? null);

// The element a page's content goes into, or null when the bar has no such slot, as in a test
export const useAppBarSlot = (name: AppBarSlotName): HTMLElement | null => useSlot(name)?.element ?? null;

// For a page: makes the bar compact at any width while the page is shown, such as for a page whose heading
// needs the room
export function useAppBarCompact(): void {
  useEffect(() => {
    update({ compactPages: store().compactPages + 1 });
    return () => update({ compactPages: store().compactPages - 1 });
  }, []);
}

// Whether the bar is compact: below `md` or the given breakpoint, or while a page asks for it
export function useIsAppBarCompact(below: "sm" | "md" = "md"): boolean {
  const narrow = useMediaQuery(useTheme().breakpoints.down(below), { noSsr: true });
  const asked = useSyncExternalStore(subscribe, () => store().compactPages > 0);
  return narrow || asked;
}

// For a page: hides the bar's navigation links while the page is shown
export function useAppBarNavHidden(): void {
  useEffect(() => {
    update({ navHiddenPages: store().navHiddenPages + 1 });
    return () => update({ navHiddenPages: store().navHiddenPages - 1 });
  }, []);
}

// Whether the bar shows its navigation links: unless a page hides them
export const useIsAppBarNavShown = (): boolean => useSyncExternalStore(subscribe, () => store().navHiddenPages === 0);

// For a page: shows a back arrow in the app bar in place of the logo while the page is shown
export function useAppBarBack({ to, label }: AppBarBack = {}): void {
  useEffect(() => ask("backs", { to, label }), [ to, label ]);
}

// For the app bar entry that draws the back arrow: the arrow the current page asks for, or null to show the logo.
// While no such entry is mounted, the shell keeps the breadcrumb trail.
export function useAppBarBackArrow(): AppBarBack | null {
  useEffect(() => ask("backArrows", Symbol("back arrow")), []);
  return useSyncExternalStore(subscribe, () => store().backs.at(-1) ?? null);
}

// Whether a back arrow is shown, which takes a page to ask for it and an entry to draw it
export const useIsAppBarBackShown = (): boolean =>
  useSyncExternalStore(subscribe, () => store().backs.length > 0 && store().backArrows.length > 0);

// For a page: puts a dot on the hamburger menu's button while there is a `notice` about the page's tools in the menu,
// such as "unsaved changes". The button's name says it in words.
export function useAppBarMenuNotice(notice: string | undefined): void {
  useEffect(() => notice === undefined ? undefined : ask("menuNotices", { text: notice }), [ notice ]);
}

// For the app bar: the notice the current page has for the hamburger menu
export const useAppBarMenuNoticeText = (): string | undefined =>
  useSyncExternalStore(subscribe, () => store().menuNotices.at(-1)?.text);

interface AppBarSlotProps {
  name: AppBarSlotName;
  sx?: SxProps<Theme>;
}

// For an app bar entry: an empty box that the current page fills. A slot inside an ActionsMenu hands its
// page content the menu.
export function AppBarSlot({ name, sx }: AppBarSlotProps) {
  const menu = use(ActionsMenuContext);
  const register = useCallback((element: HTMLDivElement) => {
    const slot = { element, menu };
    setSlots(name, [ ...registered(name), slot ]);
    return () => setSlots(name, registered(name).filter(other => other !== slot));
  }, [ name, menu ]);
  return <Box ref={register} sx={sx} />;
}

// Shows its children in a slot, or in place without one. They always render into one element of their own, which the
// slot or a box in place adopts. A portal straight into the slot would remount them each time the slot changes, losing
// their state, such as an open dialog.
function SlotPortal({ slot, children }: { slot: HTMLElement | null; children: ReactNode }) {
  const [ container ] = useState(() => {
    const element = document.createElement("div");
    element.style.display = "contents";
    return element;
  });
  useLayoutEffect(() => {
    if (!slot) {
      return undefined;
    }
    slot.appendChild(container);
    return () => container.remove();
  }, [ container, slot ]);
  const adopt = useCallback((host: HTMLElement) => {
    host.appendChild(container);
    return () => container.remove();
  }, [ container ]);
  return (
    <>
      { !slot && <Box ref={adopt} sx={{ display: "contents" }} /> }
      {createPortal(children, container)}
    </>
  );
}

// For a page: shows its heading in the app bar, or in place when the bar has no heading slot.
// The children stay in the page's tree, with its state and its providers.
export function AppBarHeading({ children }: { children: ReactNode }) {
  return <SlotPortal slot={useAppBarSlot("heading")}>{children}</SlotPortal>;
}

// For AppBarSearch: shows its children in the search slot, or in place when the bar has none
export function AppBarSearchPortal({ children }: { children: ReactNode }) {
  return <SlotPortal slot={useAppBarSlot("search")}>{children}</SlotPortal>;
}

interface AppBarToolsProps {
  // Whether the tools stay in the bar while it is compact, as `high`, or go into its hamburger menu
  priority?: "high" | "normal";
  children: ReactNode;
}

// For a page: shows its tools in the app bar, before the bar's own controls. While the bar is compact, tools
// of normal priority are lines of its hamburger menu, and render as lines through ActionsMenuContext. The
// tools stay in place where the bar has no slot for them.
export function AppBarTools({ priority = "normal", children }: AppBarToolsProps) {
  const compact = useIsAppBarCompact();
  const tools = useAppBarSlot("tools");
  const menu = useSlot("menu");
  const toMenu = compact && priority === "normal";
  if (toMenu && menu?.menu) {
    // A MenuItem needs a MenuList above it, and the portal is outside the bar's own. The tools remount as they move
    // into the menu or out of it, and lose their state, such as an open dialog.
    return (
      <SlotPortal slot={menu.element}>
        <MenuList role="group" aria-label="Page actions" disablePadding>
          <MenuLines menu={menu.menu}>{children}</MenuLines>
        </MenuList>
      </SlotPortal>
    );
  }
  return <SlotPortal slot={toMenu ? null : tools}>{children}</SlotPortal>;
}
