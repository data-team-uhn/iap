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

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { appTheme } from "@iap/frontend-commons/appTheme";
import Widget, { useWidgetFill, WidgetHeader } from "@iap/frontend-commons/components/Widget";

// MUI reads the breakpoint through matchMedia, which jsdom does not implement
const screenWide = (wide: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({
  matches: wide, media: query, onchange: null, addListener: () => undefined, removeListener: () => undefined,
  addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
}));

function SaysWhetherFilling() {
  return <div>{useWidgetFill() ? "filling" : "as tall as its content"}</div>;
}

describe("Widget", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fills the height it is given on a wide screen, when asked, and tells its content", () => {
    screenWide(true);
    render(<Widget fill><SaysWhetherFilling /></Widget>);

    expect(screen.getByText("filling")).toBeInTheDocument();
  });

  it("is as tall as its content on a narrower screen, or when not asked to fill", () => {
    screenWide(false);
    const { unmount } = render(<Widget fill><SaysWhetherFilling /></Widget>);
    expect(screen.getByText("as tall as its content")).toBeInTheDocument();
    unmount();

    screenWide(true);
    render(<Widget><SaysWhetherFilling /></Widget>);
    expect(screen.getByText("as tall as its content")).toBeInTheDocument();
  });

  it("renders its children on a Paper surface", () => {
    render(<Widget><div>widget body</div></Widget>);

    const body = screen.getByText("widget body");
    expect(body).toBeInTheDocument();
    expect(body.closest(".MuiPaper-root")).not.toBeNull();
  });

  it("renders the title as a heading when provided", () => {
    render(<Widget title="My widget"><div>body</div></Widget>);

    expect(screen.getByRole("heading", { name: "My widget" })).toBeInTheDocument();
  });

  it("links the title when titleHref is given", () => {
    render(<MemoryRouter><Widget title="My widget" titleHref="/admin/mine"><div>body</div></Widget></MemoryRouter>);

    const link = screen.getByRole("link", { name: "My widget" });
    expect(link).toHaveAttribute("href", "/admin/mine");
    expect(screen.getByRole("heading", { name: "My widget" })).toContainElement(link);
  });

  it("renders no heading when no title is given", () => {
    render(<Widget><div>body</div></Widget>);

    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("is a region named by its title", () => {
    render(<Widget title="Review queue"><div>body</div></Widget>);

    expect(screen.getByRole("region", { name: "Review queue" })).toBeInTheDocument();
  });

  it("keeps its title as the region's name when it hides its header", () => {
    render(<Widget title="Submissions" hideHeader><div>body</div></Widget>);

    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("region", { name: "Submissions" })).toBeInTheDocument();
  });

  it("is no region when it has no title", () => {
    render(<Widget><div>body</div></Widget>);

    expect(screen.queryByRole("region")).toBeNull();
  });

  it("renders the subtitle when provided", () => {
    render(<Widget title="My widget" subtitle="a short description"><div>body</div></Widget>);

    expect(screen.getByText("a short description")).toBeInTheDocument();
  });

  it("still renders its content on a Paper surface when emphasised", () => {
    render(<Widget emphasis title="Highlighted"><div>body</div></Widget>);

    expect(screen.getByText("body").closest(".MuiPaper-root")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Highlighted" })).toBeInTheDocument();
  });

  describe("surface tint", () => {
    // The tint is a colour of the app theme, so these renders need the real theme around them
    const surface = (props: { emphasis?: boolean; borderless?: boolean }) => {
      const { container, unmount } = render(
        <ThemeProvider theme={appTheme}><Widget {...props}><div>body</div></Widget></ThemeProvider>
      );
      const color = getComputedStyle(container.firstElementChild!).backgroundColor;
      unmount();
      return color;
    };

    it("tints an emphasised widget", () => {
      expect(surface({ emphasis: true })).not.toBe(surface({}));
    });

    it("drops the fill, tint included, when borderless", () => {
      expect(surface({ emphasis: true, borderless: true })).toBe("rgba(0, 0, 0, 0)");
    });
  });

  it("scrolls its content sideways when the content is wider than the widget", () => {
    const { container } = render(<Widget title="My widget"><div>body</div></Widget>);

    expect(getComputedStyle(container.firstElementChild!).overflowX).toBe("auto");
  });

  it("does not render the header when hideHeader is set", () => {
    render(<Widget title="My widget" subtitle="a description" hideHeader><div>body</div></Widget>);

    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText("a description")).toBeNull();
    // The content is still shown
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("drops its frame when borderless is set", () => {
    const { container } = render(<Widget title="My widget" borderless><div>body</div></Widget>);

    expect(getComputedStyle(container.firstElementChild!).borderStyle).toBe("none");
  });

  it("renders the action in the header, in line with the title", () => {
    render(<Widget title="My widget" action={<button>Configure</button>}><div>body</div></Widget>);

    expect(screen.getByRole("button", { name: "Configure" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My widget" })).toBeInTheDocument();
  });

  it("does not render the action when hideHeader is set", () => {
    render(<Widget title="My widget" action={<button>Configure</button>} hideHeader><div>body</div></Widget>);

    expect(screen.queryByRole("button", { name: "Configure" })).toBeNull();
  });
});

describe("WidgetHeader", () => {
  it("draws nothing without a title, a subtitle or an action", () => {
    const { container } = render(<WidgetHeader title="" subtitle="" />);

    expect(container).toBeEmptyDOMElement();
  });

  it("draws an action alone", () => {
    render(<WidgetHeader action={<button>Configure</button>} />);

    expect(screen.getByRole("button", { name: "Configure" })).toBeInTheDocument();
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
