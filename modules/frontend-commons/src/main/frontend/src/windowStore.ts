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

import { useSyncExternalStore } from "react";

// A value that every bundle on the page shares. A bundle built separately carries its own copy of each
// module, so a module variable would give each copy a value of its own; `window` is what they share.

export interface WindowStore<T> {
  // The value, created on first use
  get: () => T;
  // Replaces the value, and tells every subscriber
  set: (value: T) => void;
  // Calls `onChange` after each replacement, until the function returned is called
  subscribe: (onChange: () => void) => () => void;
}

/**
 * Creates a store keeping its value on `window`.
 *
 * @param key the name of the `window` property that holds the value; every copy of one store must use the same
 *     name, and no two stores the same
 * @param initial creates the value, the first time any copy reads it
 * @return a store that reads and replaces the value under `key`
 */
export function createWindowStore<T>(key: string, initial: () => T): WindowStore<T> {
  const holder = () => window as unknown as Record<string, T | undefined>;
  const changeEvent = `iap:storechange:${key}`;
  return {
    get: () => (holder()[key] ??= initial()),
    set: value => {
      holder()[key] = value;
      window.dispatchEvent(new CustomEvent(changeEvent));
    },
    subscribe: onChange => {
      window.addEventListener(changeEvent, onChange);
      return () => window.removeEventListener(changeEvent, onChange);
    },
  };
}

/**
 * The value of a store, rendering the component again whenever it is replaced.
 *
 * @param store the store to read
 * @return its value
 */
export const useWindowStore = <T,>(store: WindowStore<T>): T => useSyncExternalStore(store.subscribe, store.get);
