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
import userEvent from "@testing-library/user-event";

import { AppBarSlot } from "@iap/frontend-commons/appBarSlot";
import AppBarSearch from "@iap/frontend-commons/components/AppBarSearch";
import { stubPhone } from "@iap/frontend-commons/phone.fixture";

function stubWidth(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: wide && query.includes("min-width"), media: query, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  }));
}

function renderPage(query = "") {
  const onQuery = vi.fn();
  render(
    <>
      <header><AppBarSlot name="search" /></header>
      <main><AppBarSearch query={query} label="Search this page" onQuery={onQuery} onStep={vi.fn()} /></main>
    </>
  );
  return onQuery;
}

describe("AppBarSearch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("puts the field in the bar on a wide screen", () => {
    stubWidth(true);
    renderPage();

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("textbox", { name: "Search this page" }));
  });

  it("stays in place where the bar has no search slot", () => {
    stubWidth(true);
    render(<AppBarSearch query="" label="Search this page" onQuery={vi.fn()} onStep={vi.fn()} />);

    expect(screen.getByRole("textbox", { name: "Search this page" })).toBeInTheDocument();
  });

  describe("on a narrow screen", () => {
    beforeEach(() => stubPhone());

    it("opens the field from a button, and closes it with the query kept", async () => {
      const onQuery = renderPage("abc");
      const button = screen.getByRole("button", { name: "Search this page" });
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

      await userEvent.click(button);

      expect(button).toHaveAttribute("aria-expanded", "true");
      const field = screen.getByRole("textbox", { name: "Search this page" });
      expect(field).toHaveValue("abc");
      expect(field).toHaveFocus();
      await userEvent.click(screen.getByRole("button", { name: "Close the search" }));
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(button).toHaveFocus();
      expect(onQuery).not.toHaveBeenCalled();
    });

    it("closes on Escape once the query is empty", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Search this page" }));

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Search this page" })).toHaveFocus();
    });

    it("clears a query on Escape and stays open", async () => {
      const onQuery = renderPage("abc");
      await userEvent.click(screen.getByRole("button", { name: "Search this page" }));

      await userEvent.keyboard("{Escape}");

      expect(onQuery).toHaveBeenCalledExactlyOnceWith("");
      expect(screen.getByRole("textbox", { name: "Search this page" })).toBeInTheDocument();
    });

    it("stays closed after the screen widens and narrows again", async () => {
      let wide = false;
      const listeners: (() => void)[] = [];
      vi.stubGlobal("matchMedia", (query: string) => ({
        get matches() { return query.includes(wide ? "min-width" : "max-width"); },
        media: query, onchange: null,
        addEventListener: (_: string, listener: () => void) => listeners.push(listener),
        removeEventListener: () => undefined, dispatchEvent: () => false,
      }));
      const resize = (to: boolean) => {
        wide = to;
        act(() => { listeners.forEach(listener => { listener(); }); });
      };
      renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Search this page" }));

      resize(true);
      resize(false);

      expect(screen.getByRole("button", { name: "Search this page" })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("marks the button while a query is active", () => {
      renderPage("abc");

      expect(document.querySelector(".MuiBadge-dot:not(.MuiBadge-invisible)")).not.toBeNull();
    });

    it("does not mark the button without a query", () => {
      renderPage();

      expect(document.querySelector(".MuiBadge-dot:not(.MuiBadge-invisible)")).toBeNull();
    });
  });
});
