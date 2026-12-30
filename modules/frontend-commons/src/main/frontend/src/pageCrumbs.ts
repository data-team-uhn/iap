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

import { useEffect } from "react";

import { createWindowStore, useWindowStore } from "./windowStore";

// A crumb a page adds to the breadcrumb trail, after the ancestors its path names. It says what the
// path cannot, such as the schema a version's page belongs to, under the schema's title.
export interface PageCrumb {
  // The path the crumb links to
  path: string;
  // The text of the crumb
  label: string;
}

// The `window` property that holds the crumbs, so that the page and the trail share them, whichever
// bundles they come from.
export const STORE_KEY = "__iapPageCrumbs";

const NONE: PageCrumb[] = [];

const store = createWindowStore<PageCrumb[]>(STORE_KEY, () => NONE);

export const getPageCrumbs = (): PageCrumb[] => store.get();

// For a page: adds these crumbs while it is shown, and takes them away when it goes.
export function usePageCrumbs(crumbs: PageCrumb[]): void {
  // Compared as JSON, so that a new array with the same crumbs on each render changes nothing
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    store.set(JSON.parse(key) as PageCrumb[]);
    return () => store.set(NONE);
  }, [ key ]);
}

// For the trail: the crumbs the current page adds, re-rendering when they change.
export const useAddedCrumbs = (): PageCrumb[] => useWindowStore(store);
