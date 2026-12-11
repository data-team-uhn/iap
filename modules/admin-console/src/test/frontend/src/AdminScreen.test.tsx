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

import type { ReactElement } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";

import AdminScreen from "@iap/admin-console/AdminScreen";
import { AppBarSlot } from "@iap/frontend-commons/appBarSlot";
import { appTheme } from "@iap/frontend-commons/appTheme";

// The heading level comes from the app theme's `pageTitle` variant mapping.
const renderScreen = (ui: ReactElement) => render(<ThemeProvider theme={appTheme}>{ui}</ThemeProvider>);

describe("AdminScreen", () => {
  it("titles the landing page itself when no tool title is given", () => {
    renderScreen(<AdminScreen>content</AdminScreen>);

    expect(screen.getByRole("heading", { level: 1, name: "Administration" })).toBeInTheDocument();
    expect(screen.getByText("content")).toBeInTheDocument();
  });

  it("titles a tool page with its name, without any breadcrumb chrome", () => {
    renderScreen(<AdminScreen title="Submission categories">tool content</AdminScreen>);

    expect(screen.getByRole("heading", { level: 1, name: "Submission categories" })).toBeInTheDocument();
    expect(screen.getByText("tool content")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("puts what the page belongs to before its title, in the same heading", () => {
    renderScreen(<AdminScreen title="Version 1.0" titlePrefix="Clinical study">content</AdminScreen>);

    expect(screen.getByRole("heading", { level: 1, name: "Clinical study Version 1.0" })).toBeInTheDocument();
    expect(screen.getByText("Clinical study")).toHaveStyle({ fontWeight: 400 });
  });

  it("shows where the page's subject stands right after its title", () => {
    renderScreen(<AdminScreen title="Version 1.0" status={<span>Draft</span>}>content</AdminScreen>);

    expect(screen.getByRole("heading", { level: 1 }).nextElementSibling).toHaveTextContent("Draft");
  });

  it("flags a tool's page as administrative beside its title, but not the landing page", () => {
    const { unmount } = renderScreen(<AdminScreen title="Some tool">content</AdminScreen>);
    expect(screen.getByText("Admin")).toBeInTheDocument();
    unmount();

    renderScreen(<AdminScreen>content</AdminScreen>);
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
  });

  it("describes the tool under its title, outside the panel", () => {
    renderScreen(<AdminScreen title="Some tool" description="What it is for"><span>content</span></AdminScreen>);

    expect(screen.getByText("What it is for").closest(".MuiPaper-root")).toBeNull();
    expect(screen.getByText("content").closest(".MuiPaper-root")).not.toBeNull();
  });

  it("sets the content on a panel", () => {
    renderScreen(<AdminScreen title="Some tool"><span>content</span></AdminScreen>);

    expect(screen.getByText("content").closest(".MuiPaper-root")).not.toBeNull();
  });

  it("lays the content directly on the page when the panel is disabled", () => {
    renderScreen(<AdminScreen title="Some tool" disablePanel><span>content</span></AdminScreen>);

    expect(screen.getByText("content").closest(".MuiPaper-root")).toBeNull();
  });

  it("displays the main action on the heading's row", () => {
    renderScreen(<AdminScreen title="Some tool" action={<button>New thing</button>}>content</AdminScreen>);

    const row = screen.getByRole("heading", { name: "Some tool" }).parentElement?.parentElement;
    expect(row).toContainElement(screen.getByRole("button", { name: "New thing" }));
    expect(row).not.toContainElement(screen.getByText("content"));
  });

  describe("with its heading in the app bar", () => {
    // A screen \`md\` wide or wider, where the app bar shows the page's tools
    beforeEach(() => vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("min-width"), media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    })));

    const bar = (
      <header>
        <AppBarSlot name="heading" />
        <AppBarSlot name="tools" />
      </header>
    );

    it("puts what the page is of as the title, its title as the version, and its status in the bar", () => {
      renderScreen(
        <>
          {bar}
          <AdminScreen
            heading="appBar"
            title="Version 1.0"
            titlePrefix="Time off"
            status={<span>Draft</span>}
            description="The first try"
          >
            content
          </AdminScreen>
        </>
      );

      const header = screen.getByRole("banner");
      expect(header).toContainElement(screen.getByRole("heading", { level: 1, name: "Time off" }));
      for (const text of [ "Version 1.0", "Draft" ]) {
        expect(header).toContainElement(screen.getByText(text));
      }
      expect(header).not.toHaveTextContent("Admin");
      expect(header).not.toHaveTextContent("content");
    });

    it("puts the main action at the end of the bar, leaving no row for it in the page", () => {
      const { container } = renderScreen(
        <>
          {bar}
          <AdminScreen heading="appBar" title="Some tool" action={<button>New thing</button>}>content</AdminScreen>
        </>
      );

      expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "New thing" }));
      expect(container.querySelector(".MuiStack-root:empty")).not.toBeVisible();
    });

    it("titles the landing page Administration, without the Admin chip", () => {
      renderScreen(<AdminScreen heading="appBar">content</AdminScreen>);

      expect(screen.getByRole("heading", { level: 1, name: "Administration" })).toBeInTheDocument();
      expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    });
  });
});
