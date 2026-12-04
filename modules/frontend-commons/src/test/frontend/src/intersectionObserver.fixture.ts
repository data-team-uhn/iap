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

import { vi } from "vitest";

/** An IntersectionObserver a test reports visibility through. The one created last is `latest`. */
export class FakeIntersectionObserver {
  static latest: FakeIntersectionObserver | undefined;
  readonly observed = new Set<Element>();
  readonly disconnect = vi.fn();
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.latest = this;
  }
  observe(element: Element) {
    this.observed.add(element);
  }
  /** Reports each observed element whose `data-item` is in `hidden` as clipped, and the others as whole. */
  report(hidden: string[]) {
    const entries = [ ...this.observed ].map(target => ({
      target,
      intersectionRatio: hidden.includes(target.getAttribute("data-item")!) ? 0 : 1,
    }));
    this.callback(entries as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
  }
}

/** Lets a test choose which items of an AppBarTitle are clipped, through `FakeIntersectionObserver.latest`. */
export function stubIntersectionObserver() {
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
}
