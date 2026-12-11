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

import { fireEvent, render, screen, within } from "@testing-library/react";

import { AppBarTools, STORE_KEY, useAppBarMenuNotice } from "@iap/frontend-commons/appBarSlot";
import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import { onNarrowScreen, stubPhone, stubResizableScreen } from "@iap/frontend-commons/phone.fixture";
import AppBar from "@iap/homepage/AppBar";
import { loadExtensions } from "@iap/ui-extension/extensionManager";

vi.mock("@iap/ui-extension/extensionManager", () => ({
  loadExtensions: vi.fn(),
}));

const mockedLoadExtensions = vi.mocked(loadExtensions);

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, STORE_KEY);
});

// An app bar entry as loadExtensions gives it, whose component shows "<name> content"
const entry = (name: string, props: Record<string, unknown> = {}) => ({
  "ext:name": name,
  "ext:render": () => <span>{`${name} content`}</span>,
  ...props,
});

// Asserts that `first` comes before `second` in document order.
const expectBefore = (first: Element, second: Element) =>
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

describe("AppBar", () => {
  it("renders the entries grouped into their sections, in row order", async () => {
    mockedLoadExtensions.mockResolvedValue([
      entry("Account", { "ext:appBarSection": "end", "defaultOrder": 1 }),
      entry("Search", { "ext:appBarSection": "middle" }),
      entry("Theme", { "ext:appBarSection": "end", "defaultOrder": 2 }),
      entry("Brand", { "ext:appBarSection": "start" }),
    ]);

    render(<AppBar />);

    const brand = await screen.findByText("Brand content");
    const search = screen.getByText("Search content");
    const theme = screen.getByText("Theme content");
    const account = screen.getByText("Account content");
    expectBefore(brand, search);
    expectBefore(search, theme);
    // Within a section, the order loadExtensions gives
    expectBefore(account, theme);
    expect(mockedLoadExtensions).toHaveBeenCalledWith("AppBarEntry");
  });

  it("defaults an entry without a declared section to the start section", async () => {
    mockedLoadExtensions.mockResolvedValue([
      entry("End control", { "ext:appBarSection": "end" }),
      entry("Unplaced"),
    ]);

    render(<AppBar />);

    expectBefore(await screen.findByText("Unplaced content"), screen.getByText("End control content"));
  });

  it("is the page's banner", async () => {
    mockedLoadExtensions.mockResolvedValue([ entry("Brand") ]);

    render(<AppBar />);

    expect(screen.getByRole("banner")).toContainElement(await screen.findByText("Brand content"));
  });

  it("renders an empty bar when nothing is registered", async () => {
    mockedLoadExtensions.mockResolvedValue([]);

    const { container } = render(<AppBar />);

    expect(container.querySelector(".MuiToolbar-root")).not.toBeNull();
  });

  it("reports a failure to load the entries, and still renders the bar", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { /* keep the output quiet */ });
    const failure = new Error("network error");
    mockedLoadExtensions.mockRejectedValue(failure);

    const { container } = render(<AppBar />);

    await vi.waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Something went wrong loading the app bar entries", failure);
    });
    expect(container.querySelector(".MuiToolbar-root")).not.toBeNull();
    errorSpy.mockRestore();
  });

  it("keeps every end entry in the row on a wide screen, high priority or not", async () => {
    stubPhone(false);
    mockedLoadExtensions.mockResolvedValue([
      entry("Theme", { "ext:appBarSection": "end" }),
      entry("Bell", { "ext:appBarSection": "end", "ext:appBarPriority": "high" }),
    ]);

    render(<AppBar />);

    expectBefore(await screen.findByText("Theme content"), screen.getByText("Bell content"));
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("moves the end entries without high priority into the hamburger menu below md", async () => {
    stubPhone(true);
    mockedLoadExtensions.mockResolvedValue([
      entry("Brand", { "ext:appBarSection": "start" }),
      entry("Theme", {
        "ext:appBarSection": "end",
        "ext:render": () => <ActionIcon label="Theme" icon={null} onClick={vi.fn()} />,
      }),
      entry("Bell", { "ext:appBarSection": "end", "ext:appBarPriority": "high" }),
    ]);

    render(<AppBar />);

    expect(await screen.findByText("Bell content")).toBeVisible();
    expect(screen.getByText("Brand content")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Theme" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "More" }));
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Theme" })).toBeVisible();
  });

  it("marks the hamburger menu's button, in words too, while the page has a notice", async () => {
    stubPhone(true);
    mockedLoadExtensions.mockResolvedValue([]);
    function Page({ notice }: { notice?: string }) {
      useAppBarMenuNotice(notice);
      return <AppBarTools><ActionIcon label="Save" icon={null} onClick={vi.fn()} /></AppBarTools>;
    }

    const { rerender } = render(<><AppBar /><Page /></>);
    expect(await screen.findByRole("button", { name: "More" })).toBeInTheDocument();

    rerender(<><AppBar /><Page notice="unsaved changes" /></>);
    expect(screen.getByRole("button", { name: "More, unsaved changes" })).toBeInTheDocument();
  });

  it("lists the page's actions first in the hamburger menu below md", async () => {
    stubPhone(true);
    mockedLoadExtensions.mockResolvedValue([
      entry("Theme", { "ext:appBarSection": "end" }),
    ]);

    render(
      <>
        <AppBar />
        <AppBarTools><ActionIcon label="Publish" icon={null} onClick={vi.fn()} /></AppBarTools>
      </>
    );

    fireEvent.click(await screen.findByRole("button", { name: "More" }));
    const menu = screen.getByRole("menu");
    expectBefore(within(menu).getByRole("menuitem", { name: "Publish" }), within(menu).getByText("Theme content"));
  });

  it("keeps a normal priority start entry in the row on a wide screen", async () => {
    stubPhone(false);
    mockedLoadExtensions.mockResolvedValue([
      entry("Links", { "ext:appBarSection": "start", "ext:appBarPriority": "normal" }),
    ]);

    render(<AppBar />);

    expect(await screen.findByText("Links content")).toBeVisible();
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("lists a normal priority start entry in the hamburger menu below md, before the page's actions", async () => {
    stubPhone(true);
    mockedLoadExtensions.mockResolvedValue([
      entry("Links", {
        "ext:appBarSection": "start",
        "ext:appBarPriority": "normal",
        "ext:render": () => <ActionIcon label="Links" icon={null} onClick={vi.fn()} />,
      }),
      entry("Brand", { "ext:appBarSection": "start" }),
    ]);

    render(
      <>
        <AppBar />
        <AppBarTools><ActionIcon label="Publish" icon={null} onClick={vi.fn()} /></AppBarTools>
      </>
    );

    expect(await screen.findByText("Brand content")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Links" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "More" }));
    const line = (name: string) => within(screen.getByRole("menu")).getByRole("menuitem", { name });
    expectBefore(line("Links"), line("Publish"));
  });

  it("keeps an entry with ext:appBarCompactBelow in the row between sm and md, and moves it below sm", async () => {
    // At first wider than `sm`, whose query names 599.95px, and narrower than `md`
    const resize = stubResizableScreen(query => onNarrowScreen(query) && !query.includes("599"));
    const links = entry("Links", {
      "ext:appBarSection": "start",
      "ext:appBarPriority": "normal",
      "ext:appBarCompactBelow": "sm",
      "ext:render": () => <ActionIcon label="Links" icon={null} onClick={vi.fn()} />,
    });
    // Without a line of its own, the hamburger menu is not shown
    mockedLoadExtensions.mockResolvedValue([ links, entry("Theme", {
      "ext:appBarSection": "end",
      "ext:render": () => <ActionIcon label="Theme" icon={null} onClick={vi.fn()} />,
    }) ]);

    render(<AppBar />);
    expect(await screen.findByRole("button", { name: "Links" })).toBeVisible();

    resize(onNarrowScreen);

    expect(await screen.findByRole("button", { name: "More" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Links" })).not.toBeInTheDocument();
  });
});
