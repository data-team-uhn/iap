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
import { MemoryRouter } from "react-router";

import { STORE_KEY, useAppBarNavHidden } from "@iap/frontend-commons/appBarSlot";
import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import AppBarNav from "@iap/homepage/AppBarNav";
import { loadExtensions } from "@iap/ui-extension/extensionManager";

vi.mock("@iap/ui-extension/extensionManager", () => ({
  loadExtensions: vi.fn(),
}));

const mockedLoadExtensions = vi.mocked(loadExtensions);

const LINKS = [
  { "ext:name": "Dashboard", "ext:targetURL": "/" },
  { "ext:name": "Submissions", "ext:targetURL": "/Submissions" },
];

function HidingPage() {
  useAppBarNavHidden();
  return null;
}

const renderNav = (path = "/", menu: { close: () => void } | null = null) => render(
  <MemoryRouter initialEntries={[ path ]}>
    <ActionsMenuContext value={menu && { ...menu, trigger: document.body }}>
      <AppBarNav />
    </ActionsMenuContext>
  </MemoryRouter>
);

describe("AppBarNav", () => {
  // Before, not after: the unmount of a page that hid the navigation writes to the store once more
  beforeEach(() => {
    Reflect.deleteProperty(window, STORE_KEY);
    mockedLoadExtensions.mockResolvedValue(LINKS);
  });

  it("shows a link for each extension in the bar", async () => {
    renderNav();

    const nav = await screen.findByRole("navigation", { name: "Navigation" });
    expect(within(nav).getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "Submissions" })).toHaveAttribute("href", "/Submissions");
    expect(mockedLoadExtensions).toHaveBeenCalledWith("AppBarNav");
  });

  it("renders nothing without links", async () => {
    mockedLoadExtensions.mockResolvedValue([]);
    const { container } = renderNav();
    await vi.waitFor(() => expect(mockedLoadExtensions).toHaveBeenCalled());

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing while a page hides it", async () => {
    const { container } = render(
      <MemoryRouter><AppBarNav /><HidingPage /></MemoryRouter>
    );
    await vi.waitFor(() => expect(mockedLoadExtensions).toHaveBeenCalled());

    expect(container).toBeEmptyDOMElement();
  });

  it("falls back to the target for a missing label, and to the landing page for a missing target", async () => {
    mockedLoadExtensions.mockResolvedValue([ { "ext:targetURL": "/Other" }, {} ]);
    renderNav();

    expect(await screen.findByRole("link", { name: "/Other" })).toHaveAttribute("href", "/Other");
    expect(screen.getByRole("link", { name: "/" })).toHaveAttribute("href", "/");
  });

  it("marks the landing page's link current at `/` only", async () => {
    renderNav("/");

    expect(await screen.findByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Submissions" })).not.toHaveAttribute("aria-current");
  });

  it("marks a link current at a path below it", async () => {
    renderNav("/Submissions/123");

    expect(await screen.findByRole("link", { name: "Submissions" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current");
  });

  it("reports a failure to load the links", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { /* keep the output quiet */ });
    const failure = new Error("network error");
    mockedLoadExtensions.mockRejectedValue(failure);

    const { container } = renderNav();

    await vi.waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Something went wrong loading the app bar navigation", failure);
    });
    expect(container).toBeEmptyDOMElement();
    errorSpy.mockRestore();
  });

  describe("in a menu", () => {
    it("lists the links as lines, the current one selected", async () => {
      renderNav("/Submissions", { close: vi.fn() });

      const group = await screen.findByRole("group", { name: "Navigation" });
      expect(within(group).getByRole("menuitem", { name: "Submissions" })).toHaveClass("Mui-selected");
      expect(within(group).getByRole("menuitem", { name: "Dashboard" })).not.toHaveClass("Mui-selected");
    });

    it("closes the menu when a line is chosen", async () => {
      const close = vi.fn();
      renderNav("/", { close });

      fireEvent.click(await screen.findByRole("menuitem", { name: "Submissions" }));

      expect(close).toHaveBeenCalled();
    });
  });
});
