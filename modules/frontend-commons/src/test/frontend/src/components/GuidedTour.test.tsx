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

import { MenuList } from "@mui/material";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";

import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import {
  GuidedTour, TourButton, startTour, useTour, type TourStep,
} from "@iap/frontend-commons/components/GuidedTour";

const STEPS: TourStep[] = [
  { target: "#one", title: "The first zone", text: "What the first zone is for" },
  { target: "#two", title: "The second zone", text: "What the second zone is for" },
  { target: "#again", title: "Take the tour again", text: "Come back to this tour any time from here." },
];

function Screen({ onClose }: { onClose: () => void }) {
  return (
    <>
      <div id="one" />
      <div id="two" />
      <button id="again" type="button">Tour</button>
      <button type="button">Elsewhere</button>
      <GuidedTour steps={STEPS} open onClose={onClose} />
    </>
  );
}

describe("GuidedTour", () => {
  beforeEach(() => {
    // Laid out, as jsdom does not, for the steps to find their targets
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 40));
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("skipped, shows only where to start it again, without dimming the screen", async () => {
    render(<Screen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Skip tour" }));

    expect(await screen.findByText("Take the tour later")).toBeInTheDocument();
    expect(screen.getByText("Start it from here whenever you like.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Got it" })).toBeInTheDocument();
    expect(screen.queryByText(/of 3/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("skipped, ends at the first click anywhere else", async () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Skip tour" }));
    await screen.findByRole("button", { name: "Got it" });

    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Its time running out folds it just as "Got it" does; jsdom does not tell React an animation ended
  it("skipped, folds away before it ends", async () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Skip tour" }));
    const gotIt = await screen.findByRole("button", { name: "Got it" });
    vi.useFakeTimers();
    try {
      fireEvent.click(gotIt);
      expect(onClose).not.toHaveBeenCalled();

      await act(() => vi.advanceTimersByTimeAsync(300));

      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes through every step when not skipped", async () => {
    const onClose = vi.fn();
    render(<Screen onClose={onClose} />);

    expect(await screen.findByText("1 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Take the tour again")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("useTour", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("opens the first time its screen is ready, and not again once finished", () => {
    const { result, unmount } = renderHook(() => useTour("dashboard"));
    expect(result.current.open(false)).toBe(false);
    expect(result.current.open(true)).toBe(true);

    act(() => result.current.finish());
    expect(result.current.open(true)).toBe(false);
    unmount();

    // Seen in this browser, it stays closed on the next visit
    expect(renderHook(() => useTour("dashboard")).result.current.open(true)).toBe(false);
  });

  it("opens again when started, here or from anywhere on the page by its name", () => {
    const { result } = renderHook(() => useTour("dashboard"));
    act(() => result.current.finish());

    act(() => result.current.start());
    expect(result.current.open(false)).toBe(true);
    act(() => result.current.finish());

    act(() => startTour("another tour"));
    expect(result.current.open(true)).toBe(false);
    act(() => startTour("dashboard"));
    expect(result.current.open(false)).toBe(true);
  });
});

describe("TourButton", () => {
  it("is an icon button that the tour's last step can point at", () => {
    const onClick = vi.fn();
    render(<TourButton onClick={onClick} />);

    const button = screen.getByRole("button", { name: "Take the tour of this screen" });
    expect(button).toHaveAttribute("data-tour", "tour");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is a line of the menu it is in, which closes the menu", () => {
    const onClick = vi.fn();
    const close = vi.fn();
    render(
      <ActionsMenuContext value={{ close, trigger: document.body }}>
        <MenuList><TourButton onClick={onClick} /></MenuList>
      </ActionsMenuContext>
    );

    fireEvent.click(screen.getByRole("menuitem", { name: "Take the tour of this screen" }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
