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

import { useLayoutEffect, useState } from "react";

// Whether an element is too narrow for its one line of `text`, and so cuts it short. Where the browser cannot observe
// resizing, it is measured only when the element or the text changes.
export function useCutShort(element: HTMLElement | null, text: string): boolean {
  const [ cutShort, setCutShort ] = useState(false);

  useLayoutEffect(() => {
    if (!element) {
      return undefined;
    }
    const measure = () => setCutShort(element.scrollWidth > element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ element, text ]);

  return cutShort;
}
