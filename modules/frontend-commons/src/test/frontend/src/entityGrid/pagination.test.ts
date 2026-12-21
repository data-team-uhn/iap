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

import { countEntities, fetchEntityPage, scopeFilterGroups } from "@iap/frontend-commons/entityGrid/pagination";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";

const EMPTY_PAGE = {
  rows: [],
  offset: 0,
  limit: 5,
  returnedrows: 0,
  totalrows: 0,
  totalIsApproximate: false,
};

describe("fetchEntityPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("requests the right page from the homepage's pagination servlet", async () => {
    const fetchMock = stubFetch(() => jsonResponse(EMPTY_PAGE));

    await fetchEntityPage(fetch, {
      homepage: "/Submissions",
      offset: 10,
      limit: 5,
      sortBy: "jcr:lastModified",
      descending: true,
      fullText: "cancer",
      filters: [{ name: "jcr:createdBy", value: "@me" }, { name: "status", value: "draft", comparator: "<>" }],
      childFilter: { type: "sub:Review", filters: [{ name: "reviewer", value: "@me" }] },
      req: "3",
    });

    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    expect(url.pathname).toBe("/Submissions.paginate.json");
    const params = url.searchParams;
    expect(params.get("offset")).toBe("10");
    expect(params.get("limit")).toBe("5");
    expect(params.get("sortBy")).toBe("jcr:lastModified");
    expect(params.get("descending")).toBe("true");
    expect(params.get("filter")).toBe("cancer");
    expect(params.getAll("fieldName")).toEqual(["jcr:createdBy", "status"]);
    expect(params.getAll("fieldComparator")).toEqual(["=", "<>"]);
    expect(params.getAll("fieldValue")).toEqual(["@me", "draft"]);
    expect(params.get("childType")).toBe("sub:Review");
    expect(params.getAll("childFieldName")).toEqual(["reviewer"]);
    expect(params.getAll("childFieldComparator")).toEqual(["="]);
    expect(params.getAll("childFieldValue")).toEqual(["@me"]);
    expect(params.get("req")).toBe("3");
  });

  it("omits the optional parameters when not provided", async () => {
    const fetchMock = stubFetch(() => jsonResponse(EMPTY_PAGE));

    const page = await fetchEntityPage(fetch, { homepage: "/Submissions" });

    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    const params = url.searchParams;
    expect(params.get("offset")).toBe("0");
    for (const name of ["limit", "sortBy", "descending", "filter", "fieldName", "childType", "req"]) {
      expect(params.get(name)).toBeNull();
    }
    expect(page).toEqual(EMPTY_PAGE);
  });

  it("sends group parameters for every filter once any filter is grouped", async () => {
    const fetchMock = stubFetch(() => jsonResponse(EMPTY_PAGE));

    await fetchEntityPage(fetch, {
      homepage: "/Submissions",
      filters: [
        { name: "jcr:createdBy", value: "@me" },
        { name: "status", value: "submitted", group: "st" },
        { name: "status", value: "in-review", group: "st" },
      ],
    });

    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    // The servlet takes either no group or one for every filter
    expect(url.searchParams.getAll("fieldGroup")).toEqual(["", "st", "st"]);
  });

  it("omits group parameters when no filter is grouped", async () => {
    const fetchMock = stubFetch(() => jsonResponse(EMPTY_PAGE));

    await fetchEntityPage(fetch, { homepage: "/Submissions", filters: [{ name: "status", value: "draft" }] });

    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    expect(url.searchParams.getAll("fieldGroup")).toEqual([]);
  });

  it("rejects with the status when the server refuses, without reading the body", async () => {
    const json = vi.fn().mockRejectedValue(new SyntaxError("Unexpected token '<'"));
    vi.stubGlobal("fetch", vi.fn<(url: string) => Promise<Response>>(() => Promise.resolve(
      { ok: false, url: "", status: 403, json } as unknown as Response)));

    await expect(fetchEntityPage(fetch, { homepage: "/Submissions" }))
      .rejects.toMatchObject({ status: 403 });
    expect(json).not.toHaveBeenCalled();
  });
});

describe("countEntities", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for no rows, only the count", async () => {
    const fetchMock = stubFetch(() => jsonResponse({ ...EMPTY_PAGE, totalrows: 7 }));

    await countEntities(fetch, { homepage: "/Submissions", filters: [ { name: "status", value: "draft" } ] });

    const params = new URL(fetchMock.mock.calls[0][0], "http://localhost").searchParams;
    expect(params.get("limit")).toBe("0");
    expect(params.getAll("fieldValue")).toEqual([ "draft" ]);
  });

  it("gives the total and whether it is exact", async () => {
    stubFetch(() => jsonResponse({ ...EMPTY_PAGE, totalrows: 10_000, totalIsApproximate: true }));

    expect(await countEntities(fetch, { homepage: "/Submissions" })).toEqual({ total: 10_000, approximate: true });
  });

  it("rejects a count the server cut short by a failure", async () => {
    stubFetch(() => jsonResponse({ ...EMPTY_PAGE, totalrows: 3, partial: true, error: "Failed to read all the results" }));

    await expect(countEntities(fetch, { homepage: "/Submissions" })).rejects.toThrow("Failed to read all the results");
  });
});

describe("scopeFilterGroups", () => {
  it("prefixes the groups with the scope, and leaves a filter with no group alone", () => {
    expect(scopeFilterGroups("caller", [
      { name: "status", value: "draft", group: "status" },
      { name: "title", value: "x" },
    ])).toEqual([
      { name: "status", value: "draft", group: "caller:status" },
      { name: "title", value: "x" },
    ]);
  });
});
