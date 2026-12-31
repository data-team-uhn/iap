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

import { useEffect, useState } from "react";

// The names of the items that a line clips. A line is an element that hides what does not fit in it, and its items are
// the elements inside it with a `data-item` name. `items` tells one set of items from another, such as by joining their
// names. Empty where the browser cannot observe intersections.
export function useClippedItems(line: HTMLElement | null, items: string): ReadonlySet<string> {
  const [ clipped, setClipped ] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!line || typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const observer = new IntersectionObserver(entries => {
      setClipped(before => {
        const after = new Set(before);
        for (const { target, intersectionRatio } of entries) {
          const name = String(target.getAttribute("data-item"));
          if (intersectionRatio < 1) {
            after.add(name);
          } else {
            after.delete(name);
          }
        }
        return after;
      });
    }, { root: line, threshold: 1 });
    line.querySelectorAll("[data-item]").forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [ line, items ]);

  return clipped;
}
