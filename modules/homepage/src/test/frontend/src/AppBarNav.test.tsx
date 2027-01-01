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

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { inActionsMenu } from "@iap/frontend-commons/actionsMenu.fixture";
import { useWorkspacePage } from "@iap/frontend-commons/workspacePage";
import AppBarNav from "@iap/homepage/AppBarNav";
import { loadExtensions } from "@iap/ui-extension/extensionManager";
import { STORE_KEY as PERSONA_KEY, setActivePersona } from "@iap/ui-extension/personas";

vi.mock("@iap/ui-extension/extensionManager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@iap/ui-extension/extensionManager")>()),
  loadExtensions: vi.fn(),
}));

const mockedLoadExtensions = vi.mocked(loadExtensions);

const LINKS = [
  { "ext:name": "Dashboard", "ext:targetURL": "/" },
  { "ext:name": "Submissions", "ext:targetURL": "/Submissions" },
];

function WorkspacePage() {
  useWorkspacePage();
  return null;
}

const renderNav = (path = "/") => render(
  <MemoryRouter initialEntries={[ path ]}><AppBarNav /></MemoryRouter>
);

const renderInMenu = (path: string, close = vi.fn()) => render(
  <MemoryRouter initialEntries={[ path ]}>{inActionsMenu(<AppBarNav />, close)}</MemoryRouter>
);

beforeEach(() => {
  mockedLoadExtensions.mockResolvedValue(LINKS);
});

afterEach(() => {
  Reflect.deleteProperty(window, PERSONA_KEY);
});

describe("AppBarNav", () => {
  it("shows a link for each extension in the bar", async () => {
    renderNav();

    const nav = await screen.findByRole("navigation", { name: "Main" });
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

  it("leaves its room to a workspace page while one is shown", async () => {
    const shell = (workspace: boolean) => <MemoryRouter><AppBarNav />{ workspace && <WorkspacePage /> }</MemoryRouter>;
    const { rerender } = render(shell(false));
    expect(await screen.findByRole("navigation")).toBeInTheDocument();

    rerender(shell(true));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();

    rerender(shell(false));
    expect(screen.getByRole("navigation")).toBeInTheDocument();
  });

  it("shows a link only to the personas it is for", async () => {
    mockedLoadExtensions.mockResolvedValue([
      ...LINKS,
      { "ext:name": "Reviews", "ext:targetURL": "/Reviews", "ext:personas": [ "reviewer" ] },
    ]);
    renderNav();
    expect(await screen.findByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Reviews" })).not.toBeInTheDocument();

    act(() => setActivePersona("reviewer"));

    expect(screen.getByRole("link", { name: "Reviews" })).toBeInTheDocument();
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
    it("lists the links as lines, and marks the current one", async () => {
      renderInMenu("/Submissions");

      const group = await screen.findByRole("group", { name: "Navigation" });
      expect(within(group).getByRole("menuitem", { name: "Submissions" })).toHaveAttribute("aria-current", "page");
      expect(within(group).getByRole("menuitem", { name: "Dashboard" })).not.toHaveAttribute("aria-current");
    });

    it("closes the menu when a line is chosen", async () => {
      const close = vi.fn();
      renderInMenu("/", close);

      fireEvent.click(await screen.findByRole("menuitem", { name: "Submissions" }));

      expect(close).toHaveBeenCalled();
    });
  });
});
