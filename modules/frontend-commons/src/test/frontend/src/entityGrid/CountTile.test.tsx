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

import { fireEvent, render, screen } from "@testing-library/react";

import CountTile from "@iap/frontend-commons/entityGrid/CountTile";

describe("CountTile", () => {
  it("shows its count and label, and says whether it is chosen", () => {
    const onChoose = vi.fn();
    const { rerender } = render(<CountTile label="In review" count={3} chosen={false} onChoose={onChoose} />);

    const tile = screen.getByRole("button", { name: "3 In review" });
    expect(tile).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(tile);
    expect(onChoose).toHaveBeenCalledTimes(1);

    rerender(<CountTile label="In review" count={3} chosen onChoose={onChoose} />);
    expect(tile).toHaveAttribute("aria-pressed", "true");
  });

  it("holds its place with a dash until its count is known", () => {
    render(<CountTile label="In review" chosen={false} onChoose={vi.fn()} warning />);

    expect(screen.getByRole("button", { name: "– In review" })).toBeInTheDocument();
  });

  it("is tinted while a warning tile counts any", () => {
    const tile = (count: number, warning: boolean) => {
      const { unmount } = render(<CountTile label="Waiting on you" count={count} chosen={false} onChoose={vi.fn()}
        warning={warning} />);
      const color = getComputedStyle(screen.getByRole("button")).backgroundColor;
      unmount();
      return color;
    };

    expect(tile(1, true)).not.toBe(tile(1, false));
    expect(tile(0, true)).toBe(tile(0, false));
  });

  it("adds what in it needs heeding, and fits a side panel when dense", () => {
    render(<CountTile label="Open" count={5} chosen={false} onChoose={vi.fn()} detail="2 overdue" dense />);

    expect(screen.getByRole("button", { name: "5 Open 2 overdue" })).toBeInTheDocument();
  });
});
