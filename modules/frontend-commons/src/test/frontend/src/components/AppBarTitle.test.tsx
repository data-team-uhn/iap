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

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import AppBarTitle from "@iap/frontend-commons/components/AppBarTitle";
import { FakeIntersectionObserver, stubIntersectionObserver } from "@iap/frontend-commons/intersectionObserver.fixture";
import { stubPhone } from "@iap/frontend-commons/phone.fixture";
import { FakeResizeObserver } from "@iap/frontend-commons/resizeObserver.fixture";

function clip(items: string[]) {
  act(() => FakeIntersectionObserver.latest?.report(items));
}

// Lays out every element as twice as wide as the room it has
function cutShort() {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
}

describe("AppBarTitle", () => {
  beforeEach(() => {
    stubPhone(false);
    stubIntersectionObserver();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    FakeIntersectionObserver.latest = undefined;
    FakeResizeObserver.latest = undefined;
  });

  it("heads the page with the title alone", () => {
    render(<AppBarTitle title="Version 1.0" />);

    expect(screen.getByRole("heading", { level: 1, name: "Version 1.0" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more details/i })).not.toBeInTheDocument();
  });

  it("lays the identifier, version, status and details on a line over the title", () => {
    render(
      <AppBarTitle
        title="A study" identifier="IA-00012" version="Version 2" status={<span>In review</span>}
        details={[ { label: "Time left", value: "12 days" } ]}
      />
    );

    const heading = screen.getByRole("heading", { name: "A study" });
    const line = heading.previousElementSibling as HTMLElement;
    for (const text of [ "IA-00012", "Version 2", "In review", "12 days" ]) {
      expect(line).toContainElement(screen.getByText(text));
    }
    expect(line).not.toHaveTextContent("Time left");
    expect(screen.queryByRole("button", { name: /more details/i })).not.toBeInTheDocument();
  });

  it("offers the description under More details, with nothing clipped", async () => {
    render(<AppBarTitle title="A study" description="The first try" />);

    expect(screen.queryByText("The first try")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    expect(screen.getByRole("dialog", { name: "More details" })).toHaveTextContent("The first try");
  });

  it("lists only the items the line clips", async () => {
    render(
      <AppBarTitle
        title="A study" version="Version 2" status={[ <span key="a">In review</span>, <span key="b">Fast track</span> ]}
        details={[ { label: "Time left", value: "12 days" }, { label: "PI", value: "Dr. Kumbhare" } ]}
      />
    );
    clip([ "status-1", "detail-1" ]);
    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    const panel = screen.getByRole("dialog", { name: "More details" });
    expect(panel).toHaveTextContent("Fast track");
    expect(panel).toHaveTextContent("PI Dr. Kumbhare");
    expect(panel).not.toHaveTextContent("Time left");
    expect(panel).not.toHaveTextContent("In review");
  });

  it("brings an item back when the line has room for it again", () => {
    render(<AppBarTitle title="A study" status={<span>In review</span>} />);
    clip([ "status-0" ]);
    expect(screen.getByRole("button", { name: "More details…" })).toBeInTheDocument();

    clip([]);

    expect(screen.queryByRole("button", { name: "More details…" })).not.toBeInTheDocument();
  });

  it("takes a clipped item out of the tab order, leaving its copy under More details", async () => {
    render(<AppBarTitle title="A study" status={<button>In review</button>} />);
    clip([ "status-0" ]);
    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    const [ inRow, inPanel ] = screen.getAllByText("In review");
    expect(inRow.parentElement).toHaveAttribute("inert");
    expect(inPanel.closest("[inert]")).toBeNull();
  });

  it("adds the title to More details where it is cut short", async () => {
    cutShort();
    render(<AppBarTitle title="A very long title" />);

    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    expect(screen.getByRole("dialog", { name: "More details" })).toHaveTextContent("A very long title");
  });

  it("measures the title again as it resizes, after a phone's width has passed", () => {
    stubPhone();
    const { rerender } = render(<AppBarTitle title="A very long title" />);
    stubPhone(false);
    rerender(<AppBarTitle title="A very long title" />);
    expect(screen.queryByRole("button", { name: "More details…" })).not.toBeInTheDocument();

    cutShort();
    act(() => FakeResizeObserver.latest?.resize(100));

    expect(screen.getByRole("button", { name: "More details…" })).toBeInTheDocument();
  });

  it("measures the title once where the browser cannot observe resizing", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    cutShort();

    render(<AppBarTitle title="A very long title" />);

    expect(screen.getByRole("button", { name: "More details…" })).toBeInTheDocument();
  });

  it("opens More details below the bar it is in", async () => {
    render(<header><AppBarTitle title="A study" description="The first try" /></header>);
    const bar = screen.getByRole("banner");
    const measureBar = vi.spyOn(bar, "getBoundingClientRect");

    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    await waitFor(() => expect(measureBar).toHaveBeenCalled());
  });

  it("closes More details on Escape", async () => {
    render(<AppBarTitle title="A study" description="The first try" />);
    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "More details" })).not.toBeInTheDocument());
  });

  it("moves the focus into More details, and back to its button once it closes", async () => {
    render(<AppBarTitle title="A study" version={<button>Version 2</button>} />);
    clip([ "version" ]);
    const trigger = screen.getByRole("button", { name: "More details…" });
    await userEvent.click(trigger);

    const panel = screen.getByRole("dialog", { name: "More details" });
    expect(panel).toHaveFocus();
    await userEvent.tab();
    expect(within(panel).getByRole("button", { name: "Version 2" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes More details on a click outside it", async () => {
    render(<AppBarTitle title="A study" description="The first try" />);
    await userEvent.click(screen.getByRole("button", { name: "More details…" }));

    // Everything outside the open panel is under its backdrop
    await userEvent.click(document.querySelector(".MuiBackdrop-root")!);

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "More details" })).not.toBeInTheDocument());
  });

  // A box outside the line counts as clipped, even an empty one
  it("keeps an item with nothing to show inside the line, first or not", () => {
    const Nothing = () => null;
    render(<AppBarTitle title="A study" status={[ <Nothing key="a" />, <Nothing key="b" /> ]} />);

    const [ first, second ] = document.querySelectorAll("[data-item]");
    expect(first).toHaveStyle({ marginLeft: "0px", marginRight: "-8px" });
    expect(second).toHaveStyle({ marginLeft: "-8px" });
  });

  it("works where the browser cannot observe intersections", () => {
    vi.stubGlobal("IntersectionObserver", undefined);

    render(<AppBarTitle title="A study" status={<span>In review</span>} />);

    expect(screen.getByText("In review")).toBeInTheDocument();
  });

  describe("on a phone", () => {
    beforeEach(() => stubPhone());

    it("shows the identifier alone, and the whole of the rest under it", async () => {
      render(
        <AppBarTitle
          title="A study" identifier="IA-00012" version="Version 2" status={<span>In review</span>}
          details={[ { label: "PI", value: "Dr. Kumbhare" } ]} description="The first try"
        />
      );

      const trigger = screen.getByRole("button", { name: "IA-00012, more details" });
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(screen.getAllByRole("heading").map(heading => heading.textContent)).toEqual([ "A study" ]);
      expect(screen.queryByText("In review")).not.toBeInTheDocument();

      await userEvent.click(trigger);

      expect(trigger).toHaveAttribute("aria-expanded", "true");
      const panel = screen.getByRole("dialog", { name: "More details" });
      for (const text of [ "A study", "Version 2", "In review", "PI Dr. Kumbhare", "The first try" ]) {
        expect(panel).toHaveTextContent(text);
      }
    });

    it("shows the title alone as the heading, where there is no identifier and nothing more", () => {
      render(<AppBarTitle title="A study" />);

      expect(screen.getByRole("heading", { level: 1, name: "A study" })).toBeVisible();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("makes the title's button the one heading, where there is no identifier", () => {
      render(<AppBarTitle title="A study" description="The first try" />);

      const [ heading, ...others ] = screen.getAllByRole("heading");
      expect(others).toEqual([]);
      expect(heading).toBe(screen.getByRole("heading", { level: 1 }));
      expect(heading).toContainElement(screen.getByRole("button", { name: "A study, more details" }));
    });

    it("lists an identifier it cuts short under it", async () => {
      cutShort();
      render(<AppBarTitle title="A study" identifier="IA-2026-CENTRAL-00012" />);

      await userEvent.click(screen.getByRole("button", { name: "IA-2026-CENTRAL-00012, more details" }));

      expect(screen.getByRole("dialog", { name: "More details" })).toHaveTextContent("IA-2026-CENTRAL-00012A study");
    });

    it("lists a title it cuts short under it, where there is no identifier", async () => {
      cutShort();
      render(<AppBarTitle title="A very long title" />);

      await userEvent.click(screen.getByRole("button", { name: "A very long title, more details" }));

      expect(screen.getByRole("dialog", { name: "More details" })).toHaveTextContent("A very long title");
    });
  });
});
