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

import { act, render, screen } from "@testing-library/react";

import DelayedSpinner from "@iap/frontend-commons/components/DelayedSpinner";

describe("DelayedSpinner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows nothing while the load is still quick", () => {
    render(<DelayedSpinner label="Loading the page" />);

    act(() => { vi.advanceTimersByTime(299); });

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows a spinner named by its label once the load has taken 300 ms", () => {
    render(<DelayedSpinner label="Loading the page" />);

    act(() => { vi.advanceTimersByTime(300); });

    expect(screen.getByRole("progressbar", { name: "Loading the page" })).toBeInTheDocument();
  });

  it("stops waiting when it goes away before the delay", () => {
    const { unmount } = render(<DelayedSpinner label="Loading the page" />);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
