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

import { act } from "@testing-library/react";

type Matches = (query: string) => boolean;

const mediaQueryList = (query: string) => ({
  media: query, onchange: null,
  addEventListener: () => undefined, removeEventListener: () => undefined,
  addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
});

const stubScreen = (matches: Matches) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ ...mediaQueryList(query), matches: matches(query) }));

// Which media queries match on a screen narrower than every breakpoint, and on one wider than them all
export const onNarrowScreen: Matches = query => query.includes("max-width");
export const onWideScreen: Matches = query => query.includes("min-width");

// Which media queries match on a screen between `sm` and `md`, such as a tablet held upright
export const onTabletScreen: Matches = query => Number(/max-width:\s*([\d.]+)px/.exec(query)?.[1]) >= 768;

// Makes the screen as narrow as a phone's, or not, for components that ask through matchMedia
export function stubPhone(phone = true) {
  stubScreen(query => phone && onNarrowScreen(query));
}

// Makes the screen wider than every breakpoint, for components that ask through matchMedia
export function stubWideScreen() {
  stubScreen(onWideScreen);
}

// A screen that the test resizes. `matches` says which media queries match at first. The function returned resizes the
// screen, given what matches from then on, and tells the components that listen.
export function stubResizableScreen(matches: Matches): (next: Matches) => void {
  let current = matches;
  const tell: (() => void)[] = [];
  vi.stubGlobal("matchMedia", (query: string) => ({
    ...mediaQueryList(query),
    get matches() { return current(query); },
    addEventListener: (_: string, listener: (event: { matches: boolean }) => void) =>
      tell.push(() => listener({ matches: current(query) })),
  }));
  return next => {
    current = next;
    act(() => tell.forEach(change => change()));
  };
}
