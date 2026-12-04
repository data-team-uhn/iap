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

import { type ReactNode } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { STORE_KEY, useAppBarBack, type AppBarBack } from "@iap/frontend-commons/appBarSlot";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { getRoutes } from "@iap/frontend-commons/routes";
import Branding from "@iap/homepage/Branding";

vi.mock("@iap/frontend-commons/routes", () => ({
  getRoutes: vi.fn(),
}));

beforeEach(() => vi.mocked(getRoutes).mockResolvedValue([
  { "ext:targetURL": "/admin", "ext:name": "Administration" },
  { "ext:targetURL": "/admin/workflows", "ext:name": "Workflows" },
]));

afterEach(() => Reflect.deleteProperty(window, STORE_KEY));

// The application's name and logo, as the server gives them to the page in <meta> tags
beforeAll(() => {
  const metas = { title: "Test App", logoLight: "/light.svg", logoDark: "/dark.svg" };
  for (const [name, content] of Object.entries(metas)) {
    const meta = document.createElement("meta");
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
  }
});

// A page that asks for a back arrow
function BackPage(props: AppBarBack) {
  useAppBarBack(props);
  return null;
}

const renderBranding = (page: ReactNode = null, path = "/") => render(
  <ThemeProvider theme={appTheme} defaultMode="light">
    <MemoryRouter initialEntries={[ path ]}>
      <Branding />
      {page}
    </MemoryRouter>
  </ThemeProvider>
);

describe("Branding", () => {
  it("displays the wordmark for the active scheme, named by the application name", async () => {
    renderBranding();

    for (const wordmark of await screen.findAllByAltText("Test App")) {
      expect(wordmark).toHaveAttribute("src", "/light.svg");
    }
  });

  it("links back to the homepage", async () => {
    renderBranding();

    expect((await screen.findAllByAltText("Test App"))[0].closest("a")).toHaveAttribute("href", "/");
  });

  it("shows a back arrow to the nearest crumb in place of the logo when the page asks", async () => {
    renderBranding(<BackPage />, "/admin/workflows/time-off");

    const back = await screen.findByRole("link", { name: "Back to Workflows" });
    expect(back).toHaveAttribute("href", "/admin/workflows");
    expect(screen.queryByAltText("Test App")).not.toBeInTheDocument();
  });

  it("leads the back arrow where the page says, named as it says", () => {
    renderBranding(<BackPage to="/admin" label="Back to the console" />, "/admin/workflows/time-off");

    expect(screen.getByRole("link", { name: "Back to the console" })).toHaveAttribute("href", "/admin");
  });

  it("leads the back arrow to the landing page when there is no crumb", () => {
    renderBranding(<BackPage />, "/somewhere");

    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
  });
});
