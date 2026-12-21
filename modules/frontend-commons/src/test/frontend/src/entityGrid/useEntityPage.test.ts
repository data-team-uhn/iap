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

import { useState } from "react";

import { renderHook, waitFor } from "@testing-library/react";

import type { EntityGridConfig } from "@iap/frontend-commons/entityGrid/registry";
import useEntityPage, { toFirstPage } from "@iap/frontend-commons/entityGrid/useEntityPage";
import { jsonResponse, sentRequests, stubFetch } from "@iap/frontend-commons/fetch.fixture";

const EMPTY_PAGE = { rows: [], offset: 0, limit: 10, returnedrows: 0, totalrows: 0, totalIsApproximate: false };

const servingEmptyPages = () => stubFetch(() => jsonResponse(EMPTY_PAGE));

describe("useEntityPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps a caller's group apart from a column filter's group of the same name", async () => {
    const fetchMock = servingEmptyPages();

    renderHook(() => useEntityPage({
      config: { homepage: "/Submissions", columns: [] },
      paginationModel: { page: 0, pageSize: 10 },
      setPaginationModel: vi.fn(),
      descending: false,
      filters: [
        { name: "status", value: "draft", group: "item0" },
        { name: "status", value: "submitted", group: "item0" },
      ],
      columnFilters: [ { name: "title", comparator: "ILIKE", value: "%study%", group: "item0" } ],
      fullText: "",
      refreshToken: 0,
    }));

    await waitFor(() => { expect(fetchMock).toHaveBeenCalled(); });
    const groups = new URL(fetchMock.mock.calls[0][0], "http://localhost").searchParams.getAll("fieldGroup");
    expect(groups).toHaveLength(3);
    // The caller's two status filters share a group and are ORed; the title filter has its own group
    expect(groups[1]).toBe(groups[0]);
    expect(groups[2]).not.toBe(groups[0]);
  });

  it("starts a new type's list on its first page, without reading the old page of it", async () => {
    servingEmptyPages();
    const usePageFromState = ({ config }: { config: EntityGridConfig }) => {
      const [ paginationModel, setPaginationModel ] = useState({ page: 2, pageSize: 10 });
      return useEntityPage({ config, paginationModel, setPaginationModel, descending: false, columnFilters: [],
        fullText: "", refreshToken: 0 });
    };

    const { rerender } = renderHook(usePageFromState, { initialProps: { config: { homepage: "/Submissions", columns: [] } } });
    await waitFor(() => { expect(sentRequests()).toHaveLength(1); });
    rerender({ config: { homepage: "/Reviews", columns: [] } });
    await waitFor(() => { expect(sentRequests()).toHaveLength(2); });

    expect(sentRequests().map(request => {
      const url = new URL(request.url, "http://localhost");
      return `${url.pathname} ${url.searchParams.get("offset")}`;
    })).toEqual([ "/Submissions.paginate.json 20", "/Reviews.paginate.json 0" ]);
  });
});

describe("toFirstPage", () => {
  it("keeps the model it is given when that is already the first page", () => {
    const model = { page: 0, pageSize: 10 };
    expect(toFirstPage(model)).toBe(model);
  });

  it("moves any other page to the first one of the same size", () => {
    expect(toFirstPage({ page: 3, pageSize: 25 })).toEqual({ page: 0, pageSize: 25 });
  });
});
