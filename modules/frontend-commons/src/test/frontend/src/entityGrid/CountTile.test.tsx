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
import userEvent from "@testing-library/user-event";

import CountTile from "@iap/frontend-commons/entityGrid/CountTile";

// The background of a tile with the given count, drawn alone
function getTileBackground(count: number, warning: boolean): string {
  const { unmount } = render(<CountTile label="Waiting on you" count={count} chosen={false} onChoose={vi.fn()}
    warning={warning} />);
  const color = getComputedStyle(screen.getByRole("button")).backgroundColor;
  unmount();
  return color;
}

describe("CountTile", () => {
  it("is named by its count and label", () => {
    render(<CountTile label="In review" count={3} chosen={false} onChoose={vi.fn()} />);

    expect(screen.getByRole("button", { name: "3 In review" })).toHaveAttribute("aria-busy", "false");
  });

  it("reports a click", () => {
    const onChoose = vi.fn();
    render(<CountTile label="In review" count={3} chosen={false} onChoose={onChoose} />);

    fireEvent.click(screen.getByRole("button"));

    expect(onChoose).toHaveBeenCalledOnce();
  });

  it("says whether it is chosen", () => {
    const { rerender } = render(<CountTile label="In review" count={3} chosen={false} onChoose={vi.fn()} />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "false");

    rerender(<CountTile label="In review" count={3} chosen onChoose={vi.fn()} />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");
  });

  it("holds its place with a dash, named by its label alone, until its count is known", () => {
    render(<CountTile label="In review" chosen={false} onChoose={vi.fn()} />);

    expect(screen.getByText("–")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "In review" })).toHaveAttribute("aria-busy", "true");
  });

  it("marks a count the server stopped short of as a lower bound", () => {
    render(<CountTile label="Closed" count={10_000} approximate chosen={false} onChoose={vi.fn()} />);

    expect(screen.getByRole("button", { name: "10000+ Closed" })).toBeInTheDocument();
  });

  it("is tinted while a warning tile counts above zero", () => {
    expect(getTileBackground(1, true)).not.toBe(getTileBackground(1, false));
  });

  it("is not tinted while a warning tile counts zero", () => {
    expect(getTileBackground(0, true)).toBe(getTileBackground(0, false));
  });

  it("outlines itself when reached with the keyboard", async () => {
    render(<CountTile label="In review" count={3} chosen={false} onChoose={vi.fn()} />);

    await userEvent.tab();

    expect(screen.getByRole("button")).toHaveClass("Mui-focusVisible");
    expect(getComputedStyle(screen.getByRole("button")).outlineStyle).toBe("solid");
  });
});
