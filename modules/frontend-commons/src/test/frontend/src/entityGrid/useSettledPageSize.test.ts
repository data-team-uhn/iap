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

import { act, renderHook } from "@testing-library/react";

import useSettledPageSize, { SETTLE_MILLISECONDS } from "@iap/frontend-commons/entityGrid/useSettledPageSize";

const settle = (milliseconds = SETTLE_MILLISECONDS) => act(() => { vi.advanceTimersByTime(milliseconds); });

describe("useSettledPageSize", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: [ "setTimeout", "clearTimeout" ] }); });

  afterEach(() => { vi.useRealTimers(); });

  it("takes a page size given as it is", () => {
    const { result, rerender } = renderHook(({ size }) => useSettledPageSize(size, false, true),
      { initialProps: { size: 5 } });

    expect(result.current).toBe(5);
    rerender({ size: 10 });
    expect(result.current).toBe(10);
  });

  it("waits for one worked out from the height to stop changing, and takes only the last", () => {
    const taken: (number | undefined)[] = [];
    const { rerender } = renderHook(({ size }) => { taken.push(useSettledPageSize(size, true, true)); },
      { initialProps: { size: 5 } });

    settle(SETTLE_MILLISECONDS - 1);
    rerender({ size: 14 });
    settle(SETTLE_MILLISECONDS - 1);
    rerender({ size: 11 });
    settle();

    expect([ ...new Set(taken) ]).toEqual([ undefined, 11 ]);
  });

  it("keeps the largest one on the first page, which holds the rows of a smaller one", () => {
    const { result, rerender } = renderHook(({ size, first }) => useSettledPageSize(size, true, first),
      { initialProps: { size: 14, first: true } });
    settle();

    rerender({ size: 10, first: true });
    settle();
    expect(result.current).toBe(14);
    rerender({ size: 10, first: false });
    expect(result.current).toBe(10);
    rerender({ size: 16, first: true });
    settle();
    expect(result.current).toBe(16);
  });

  it("keeps the last one taken while the next settles", () => {
    const { result, rerender } = renderHook(({ size }) => useSettledPageSize(size, true, false),
      { initialProps: { size: 14 } });
    settle();

    rerender({ size: 10 });
    expect(result.current).toBe(14);
    settle();
    expect(result.current).toBe(10);
  });
});
