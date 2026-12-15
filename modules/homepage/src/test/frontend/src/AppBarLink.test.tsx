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
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import AppBarLink from "@iap/homepage/AppBarLink";

const SUBMISSIONS = { "ext:name": "Submissions", "ext:targetURL": "/Submissions" };
const DASHBOARD = { "ext:name": "Dashboard", "ext:targetURL": "/" };

const renderAt = (path: string, extension: Record<string, unknown>) => render(
  <MemoryRouter initialEntries={[ path ]}><AppBarLink extension={extension} /></MemoryRouter>
);

describe("AppBarLink", () => {
  it("leads to its page", () => {
    renderAt("/", SUBMISSIONS);

    const link = screen.getByRole("link", { name: "Submissions" });
    expect(link).toHaveAttribute("href", "/Submissions");
    expect(link).not.toHaveAttribute("aria-current");
  });

  it.each([
    [ "its page", "/Submissions", SUBMISSIONS, "page" ],
    [ "a page under its own", "/Submissions/ab/cd", SUBMISSIONS, "true" ],
    [ "the landing page", "/", DASHBOARD, "page" ],
  ])("is marked on %s", (_case, path, extension, current) => {
    renderAt(path, extension);

    expect(screen.getByRole("link")).toHaveAttribute("aria-current", current);
  });

  it.each([
    [ "another page whose path starts alike", "/SubmissionsArchive", SUBMISSIONS ],
    [ "any page but the landing page, leading to that", "/profile", DASHBOARD ],
  ])("is not marked on %s", (_case, path, extension) => {
    renderAt(path, extension);

    expect(screen.getByRole("link")).not.toHaveAttribute("aria-current");
  });

  it("is a line in a menu", () => {
    render(
      <MemoryRouter>
        <ActionsMenuContext value={{ close: vi.fn(), trigger: document.body }}>
          <MenuList><AppBarLink extension={SUBMISSIONS} /></MenuList>
        </ActionsMenuContext>
      </MemoryRouter>
    );

    expect(screen.getByRole("menuitem", { name: "Submissions" })).toHaveAttribute("href", "/Submissions");
  });
});
