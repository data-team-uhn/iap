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
import { stubFetch } from "@iap/frontend-commons/fetch.fixture";
import SubmissionsView from "@iap/submissions/SubmissionsView";
import { tagAware } from "@iap/tags/tagDefinitions.fixture";

const PAGE = { rows: [ { "@path": "/Submissions/ab/one", "@name": "one", "title": "Test my drug" } ],
  offset: 0, limit: 5, returnedrows: 1, totalrows: 1, totalIsApproximate: false };

const renderView = (extension?: Record<string, unknown>) => render(
  <ThemeProvider theme={appTheme} defaultMode="light">
    <MemoryRouter><SubmissionsView extension={extension} /></MemoryRouter>
  </ThemeProvider>
);

describe("SubmissionsView", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists every submission the person may read, to search and to open", async () => {
    const fetchMock = stubFetch({}, tagAware(PAGE));

    renderView();

    expect(await screen.findByRole("link", { name: "Test my drug" })).toHaveAttribute("href", "/Submissions/ab/one");
    expect(screen.getByRole("heading", { level: 1, name: "Submissions" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search submissions" })).toBeInTheDocument();
    const listing = fetchMock.mock.calls.map(([ url ]) => url).find(url => url.includes(".paginate.json")) ?? "";
    // Nothing but what the server lets the person read limits the list
    expect(new URL(listing, "http://localhost").searchParams.getAll("fieldName")).toEqual([]);
  });

  it("is headed by the extension's name", () => {
    stubFetch({}, tagAware(PAGE));

    renderView({ "ext:name": "Studies" });

    expect(screen.getByRole("heading", { level: 1, name: "Studies" })).toBeInTheDocument();
  });

  it("shows the columns the extension names, in their order", async () => {
    stubFetch({}, tagAware(PAGE));

    renderView({ "ext:columns": [ "title", "approvals", "tags" ] });

    await screen.findByRole("link", { name: "Test my drug" });
    expect(screen.getAllByRole("columnheader").map(header => header.textContent))
      .toEqual([ "Title", "Approvals", "Status" ]);
  });
});
