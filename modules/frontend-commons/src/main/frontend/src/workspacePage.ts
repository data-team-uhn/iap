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

import { useEffect, useSyncExternalStore } from "react";

// A workspace page fills the screen, such as a diagram editor. The shell leaves out the footer and the app
// bar's navigation links, keeps the breadcrumb trail to one dense line, and gives the page a fixed height.

// The `window` property that counts the workspace pages shown, so that the page and the shell share it,
// whichever bundles they come from
export const STORE_KEY = "__iapWorkspacePages";
const CHANGE_EVENT = "iap:workspacepagechange";

const holder = () => window as unknown as Record<string, number | undefined>;

const count = (): number => holder()[STORE_KEY] ?? 0;

const addToCount = (change: number): void => {
  holder()[STORE_KEY] = count() + change;
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
};

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

// For a page: makes it a workspace page while it is shown
export function useWorkspacePage(): void {
  useEffect(() => {
    addToCount(1);
    return () => addToCount(-1);
  }, []);
}

// For the shell: whether the current page is a workspace page
export const useIsWorkspacePage = (): boolean => useSyncExternalStore(subscribe, () => count() > 0);
