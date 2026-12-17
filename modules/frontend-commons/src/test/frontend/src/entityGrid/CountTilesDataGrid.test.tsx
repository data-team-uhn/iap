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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import CountTilesDataGrid, { type CountedTile } from "@iap/frontend-commons/entityGrid/CountTilesDataGrid";
import { registerEntityType } from "@iap/frontend-commons/entityGrid/registry";
import { jsonResponse, sentRequests, stubFetch } from "@iap/frontend-commons/fetch.fixture";

const TILED_TYPE = "test/TiledEntity";
registerEntityType(TILED_TYPE, {
  homepage: "/TiledEntities",
  columns: [ { field: "title", headerName: "Title" } ],
});

const SETTING = "iap.test.tile";
const TILES: CountedTile[] = [
  { key: "open", label: "Open", filters: [ { name: "status", value: "open" } ] },
  { key: "late", label: "Late", filters: [ { name: "status", value: "late" } ], warning: true },
];
const COUNTS: Record<string, number> = { open: 3, late: 1 };

const paramsOf = (url: string) => new URL(url, "http://localhost").searchParams;
const isCount = (url: string) => paramsOf(url).get("limit") === "0";
// Only the pages, since the grid's own library also sends requests
const requested = () => sentRequests().map(request => request.url).filter(url => url.includes(".paginate.json"));
// The filter values of each page the grid read, in order
const listed = () => requested().filter(url => !isCount(url)).map(url => paramsOf(url).getAll("fieldValue").join());

// A server counting each status as COUNTS says, unless `counting` answers instead
function stubServer(counting?: () => Response | Promise<Response>) {
  return stubFetch(({ url }) => {
    if (isCount(url) && counting) {
      return counting();
    }
    const rows = isCount(url) ? [] : [ { "@path": "/TiledEntities/a", "title": "First" } ];
    return jsonResponse({ rows, offset: 0, limit: 5, returnedrows: rows.length,
      totalrows: isCount(url) ? COUNTS[paramsOf(url).get("fieldValue") ?? ""] : 1, totalIsApproximate: false });
  });
}

const grid = (props: Partial<Parameters<typeof CountTilesDataGrid>[0]> = {}) => (
  <CountTilesDataGrid entityType={TILED_TYPE} tiles={TILES} tilesLabel="By status" settingKey={SETTING}
    filters={[ { name: "owner", value: "@me" } ]} disableVirtualization {...props} />
);

describe("CountTilesDataGrid", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("counts each tile on the server, over a grid listing everything", async () => {
    stubServer();
    const onCounted = vi.fn();

    render(grid({ onCounted }), { wrapper: MemoryRouter });

    expect(await screen.findByRole("button", { name: "3 Open" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 Late" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "By status" })).toBeInTheDocument();
    expect(await screen.findByText("First")).toBeInTheDocument();
    expect(onCounted).toHaveBeenCalled();
    expect(listed()).toEqual([ "@me" ]);
    expect(requested().every(url => url.startsWith("/TiledEntities.paginate.json"))).toBe(true);
  });

  it("lists only what the chosen tile counts, and everything once it is chosen again", async () => {
    stubServer();

    render(grid(), { wrapper: MemoryRouter });
    const open = await screen.findByRole("button", { name: "3 Open" });
    await userEvent.click(open);

    expect(open).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(listed().at(-1)).toBe("open"));

    await userEvent.click(open);
    expect(open).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => expect(listed().at(-1)).toBe("@me"));
  });

  it("remembers the chosen tile", async () => {
    stubServer();

    const { unmount } = render(grid(), { wrapper: MemoryRouter });
    await userEvent.click(await screen.findByRole("button", { name: "1 Late" }));
    unmount();
    render(grid(), { wrapper: MemoryRouter });

    expect(await screen.findByRole("button", { name: "1 Late" })).toHaveAttribute("aria-pressed", "true");
  });

  it("lists everything when the tile remembered is gone", async () => {
    window.localStorage.setItem(SETTING, JSON.stringify("retired"));
    stubServer();

    render(grid(), { wrapper: MemoryRouter });

    await screen.findByRole("button", { name: "3 Open" });
    expect(listed()).toEqual([ "@me" ]);
  });

  it("shows the tiles before they are counted", async () => {
    stubServer(() => new Promise<Response>(() => undefined));
    const onCounted = vi.fn();

    render(grid({ onCounted }), { wrapper: MemoryRouter });

    expect(await screen.findByText("First")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "– Open" })).toBeInTheDocument();
    expect(onCounted).not.toHaveBeenCalled();
  });

  it("leaves out the tiles and the choice when they cannot be counted", async () => {
    window.localStorage.setItem(SETTING, JSON.stringify("open"));
    stubServer(() => jsonResponse({}, 503));
    const onCounted = vi.fn();

    render(grid({ onCounted }), { wrapper: MemoryRouter });

    await waitFor(() => expect(screen.queryByRole("group", { name: "By status" })).not.toBeInTheDocument());
    await waitFor(() => expect(listed().at(-1)).toBe("@me"));
    expect(onCounted).toHaveBeenCalled();
  });

  it("counts again when told to refresh, and keeps the earlier counts if that fails", async () => {
    let failing = false;
    stubServer(() => (failing ? jsonResponse({}, 503) : jsonResponse({ rows: [], totalrows: 7 })));

    const { rerender } = render(grid(), { wrapper: MemoryRouter });
    await screen.findByRole("button", { name: "7 Open" });
    const before = requested().filter(isCount).length;
    failing = true;
    rerender(grid({ refreshToken: 1 }));

    await waitFor(() => expect(requested().filter(isCount)).toHaveLength(before + TILES.length));
    expect(screen.getByRole("button", { name: "7 Open" })).toBeInTheDocument();
  });

  it("does not count again for tiles that are new objects with the same content", async () => {
    stubServer();

    const { rerender } = render(grid(), { wrapper: MemoryRouter });
    await screen.findByRole("button", { name: "3 Open" });
    rerender(grid({ tiles: TILES.map(tile => ({ ...tile })) }));

    expect(requested().filter(isCount)).toHaveLength(TILES.length);
  });

  it("reads another homepage, and only entities with a matching descendant, when asked to", async () => {
    stubServer();

    render(grid({ homepage: "/Elsewhere", childFilter: { type: "test:Review", filters: [] } }),
      { wrapper: MemoryRouter });
    await screen.findByRole("button", { name: "3 Open" });

    expect(requested().every(url => url.startsWith("/Elsewhere.paginate.json")
      && paramsOf(url).get("childType") === "test:Review")).toBe(true);
  });

  it("names a type nobody registered", () => {
    stubServer();

    render(grid({ entityType: "test/Unregistered" }), { wrapper: MemoryRouter });

    expect(screen.getByText("Unknown entity type: test/Unregistered")).toBeInTheDocument();
    expect(requested()).toEqual([]);
  });
});
