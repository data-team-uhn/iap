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

import { AppBarSlot } from "@iap/frontend-commons/appBarSlot";
import AppBarSearch from "@iap/frontend-commons/components/AppBarSearch";
import {
  onNarrowScreen, onWideScreen, stubPhone, stubResizableScreen, stubWideScreen,
} from "@iap/frontend-commons/phone.fixture";

const search = (query = "", onQuery = vi.fn()) => (
  <AppBarSearch query={query} label="Search this page" onQuery={onQuery} onPrevious={vi.fn()} onNext={vi.fn()} />
);

function renderPage(query = "") {
  const onQuery = vi.fn();
  render(
    <>
      <header><AppBarSlot name="search" /><button>Notifications</button></header>
      <main>{search(query, onQuery)}</main>
    </>
  );
  return onQuery;
}

describe("AppBarSearch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("puts the field in the bar on a wide screen", () => {
    stubWideScreen();
    renderPage();

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("textbox", { name: "Search this page" }));
  });

  it.each([
    [ "wide", stubWideScreen ],
    [ "narrow", stubPhone ],
  ])("is the field in place on a %s screen where the bar has no search slot", (_, stubScreen) => {
    stubScreen();
    render(search());

    expect(screen.getByRole("textbox", { name: "Search this page" })).toBeInTheDocument();
  });

  describe("on a narrow screen", () => {
    beforeEach(() => stubPhone());

    it("opens the field from a button, and closes it with the query kept", async () => {
      const onQuery = renderPage("abc");
      const button = screen.getByRole("button", { name: "Search this page, search active" });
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
      await userEvent.click(screen.getByRole("button", { name: "Search this page, search active" }));

      await userEvent.keyboard("{Escape}");

      expect(onQuery).toHaveBeenCalledExactlyOnceWith("");
      expect(screen.getByRole("textbox", { name: "Search this page" })).toBeInTheDocument();
    });

    it("closes when the focus moves to a control of the bar it covers", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Search this page" }));
      expect(screen.getByRole("textbox")).toHaveFocus();

      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Close the search" })).toHaveFocus();
      await userEvent.tab();

      expect(screen.getByRole("button", { name: "Notifications" })).toHaveFocus();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("stays open when the window loses the focus", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Search this page" }));

      fireEvent.blur(screen.getByRole("textbox"), { relatedTarget: null });

      expect(screen.getByRole("textbox")).toBeInTheDocument();
    });

    it("stays closed after the screen widens and narrows again", async () => {
      const resize = stubResizableScreen(onNarrowScreen);
      renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Search this page" }));

      resize(onWideScreen);
      resize(onNarrowScreen);

      expect(screen.getByRole("button", { name: "Search this page" })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });
  });
});
