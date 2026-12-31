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

import { useLayoutEffect, useRef } from "react";

// Keeps the keyboard focus on a list when one of its items goes, and the button that removed it goes too. The focus
// moves to the last button of the item now in its place, or to `fallback` once the list is empty. Each child of the
// element `list` refers to shows the item of the key at the same place in `keys`, and ends with the button that removes
// it. Call `noteRemoval` with the key of the item about to go. Nothing moves while that item is still there, as when
// its removal fails.
export function useFocusAfterRemoval<L extends HTMLElement, F extends HTMLElement>(keys: string[]) {
  const list = useRef<L>(null);
  const fallback = useRef<F>(null);
  const removal = useRef<{ key: string; index: number }>(null);
  useLayoutEffect(() => {
    if (!removal.current || keys.includes(removal.current.key)) {
      return;
    }
    const items = [ ...list.current?.children ?? [] ];
    const next = items.at(Math.min(removal.current.index, items.length - 1));
    const buttons = [ ...next?.querySelectorAll("button") ?? [] ];
    (buttons.at(-1) ?? fallback.current)?.focus();
    removal.current = null;
  });
  const noteRemoval = (key: string) => {
    removal.current = { key, index: keys.indexOf(key) };
  };
  return { list, fallback, noteRemoval };
}
