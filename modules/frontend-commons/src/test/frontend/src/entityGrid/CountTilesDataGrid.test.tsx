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

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import type { TileDefinition } from "@iap/frontend-commons/entityGrid/CountTiles";
import CountTilesDataGrid, {
  type CountTilesDataGridProps,
} from "@iap/frontend-commons/entityGrid/CountTilesDataGrid";
import { registerEntityType } from "@iap/frontend-commons/entityGrid/registry";
import { jsonResponse, sentRequests, stubFetch } from "@iap/frontend-commons/fetch.fixture";

const TILED_TYPE = "test/TiledEntity";
registerEntityType(TILED_TYPE, {
  homepage: "/TiledEntities",
  columns: [ { field: "title", headerName: "Title" } ],
});

const SETTING = "iap.test.tile";
const TILES: TileDefinition[] = [
  { key: "open", label: "Open", filters: [ { name: "status", value: "open" } ] },
  { key: "late", label: "Late", filters: [ { name: "status", value: "late" } ], warning: true },
];
const COUNTS: Record<string, number> = { open: 3, late: 1 };

const getSearchParams = (url: string) => new URL(url, "http://localhost").searchParams;
const isCountRequest = (url: string) => getSearchParams(url).get("limit") === "0";
// Only the servlet's, since the grid's own library also sends requests
const getServerRequests = () => sentRequests().map(request => request.url).filter(url => url.includes(".paginate.json"));
const getCountRequests = () => getServerRequests().filter(isCountRequest);
// The status a count asks about, beside the grid's own condition
const getCountedStatus = (url: string) => getSearchParams(url).getAll("fieldValue").find(value => value !== "@me");

// A count of `total`, or a failure when there is none
const getCountResponse = (total?: number) => (total === undefined ? jsonResponse({}, 503)
  : jsonResponse({ rows: [], offset: 0, limit: 0, returnedrows: 0, totalrows: total, totalIsApproximate: false }));

// A page of one row, titled after the filter values it was asked for, such as "Listing @me and open"
const getListResponse = (url: string) => jsonResponse({
  rows: [ { "@path": "/TiledEntities/a", "title": `Listing ${getSearchParams(url).getAll("fieldValue").join(" and ")}` } ],
  offset: 0, limit: 5, returnedrows: 1, totalrows: 1, totalIsApproximate: false,
});

// A server counting each status as COUNTS says, unless `count` answers instead
function stubServer(count: (status?: string) => Response | Promise<Response> = status => getCountResponse(
  status === undefined ? undefined : COUNTS[status])) {
  return stubFetch(({ url }) => (isCountRequest(url) ? count(getCountedStatus(url)) : getListResponse(url)));
}

const createGrid = (props: Partial<CountTilesDataGridProps> = {}) => (
  <CountTilesDataGrid entityType={TILED_TYPE} tiles={TILES} tilesLabel="By status" settingKey={SETTING}
    filters={[ { name: "owner", value: "@me" } ]} disableVirtualization {...props} />
);
const renderGrid = (props: Partial<CountTilesDataGridProps> = {}) =>
  render(createGrid(props), { wrapper: MemoryRouter });

// Lets the responses already sent be read
const settleResponses = () => act(() => new Promise(resolve => { setTimeout(resolve, 0); }));

describe("CountTilesDataGrid", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("counts each tile on the server, within the grid's own filters", async () => {
    stubServer();

    renderGrid();

    expect(await screen.findByRole("button", { name: "3 Open" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 Late" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "By status" })).toBeInTheDocument();
    expect(getCountRequests().map(url => getSearchParams(url).getAll("fieldValue")))
      .toEqual([ [ "@me", "open" ], [ "@me", "late" ] ]);
  });

  it("lists what the grid's own filters allow while no tile is chosen", async () => {
    stubServer();

    renderGrid();

    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
  });

  it("lists only what the chosen tile counts, and everything once it is chosen again", async () => {
    stubServer();
    renderGrid();
    const open = await screen.findByRole("button", { name: "3 Open" });

    await userEvent.click(open);
    expect(open).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Listing @me and open")).toBeInTheDocument();

    await userEvent.click(open);
    expect(open).toHaveAttribute("aria-pressed", "false");
    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
  });

  it("remembers the chosen tile", async () => {
    stubServer();
    const { unmount } = renderGrid();
    await userEvent.click(await screen.findByRole("button", { name: "1 Late" }));
    unmount();

    renderGrid();

    expect(await screen.findByRole("button", { name: "1 Late" })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Listing @me and late")).toBeInTheDocument();
  });

  it("lists everything when the tile remembered is gone", async () => {
    window.localStorage.setItem(SETTING, JSON.stringify("retired"));
    stubServer();

    renderGrid();

    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
  });

  it("holds the tiles' places while they are counted, already listing what the remembered tile counts", async () => {
    window.localStorage.setItem(SETTING, JSON.stringify("open"));
    stubServer(() => new Promise<Response>(() => undefined));

    renderGrid();

    expect(await screen.findByText("Listing @me and open")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveAttribute("aria-busy", "true");
  });

  it("leaves out a tile that cannot be counted, and stops listing by it", async () => {
    window.localStorage.setItem(SETTING, JSON.stringify("open"));
    stubServer(status => getCountResponse(status === "late" ? 1 : undefined));

    renderGrid();

    expect(await screen.findByRole("button", { name: "1 Late" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Open/ })).not.toBeInTheDocument();
    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
  });

  it("leaves out the whole row when no tile can be counted", async () => {
    stubServer(() => getCountResponse());

    renderGrid();

    await waitFor(() => expect(screen.queryByRole("group", { name: "By status" })).not.toBeInTheDocument());
    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
  });

  it("shows no row and counts nothing without tiles", async () => {
    stubServer();

    renderGrid({ tiles: [] });

    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    expect(getCountRequests()).toEqual([]);
  });

  it("counts again when told to refresh", async () => {
    let open = 3;
    stubServer(status => getCountResponse(status === "open" ? open : 1));
    const { rerender } = renderGrid();
    await screen.findByRole("button", { name: "3 Open" });

    open = 4;
    rerender(createGrid({ refreshToken: 1 }));

    expect(await screen.findByRole("button", { name: "4 Open" })).toBeInTheDocument();
  });

  it("keeps a tile's earlier count when counting it again fails", async () => {
    let refreshed = false;
    stubServer(status => getCountResponse(status === "open" ? (refreshed ? undefined : 3) : (refreshed ? 2 : 1)));
    const { rerender } = renderGrid();
    await screen.findByRole("button", { name: "3 Open" });

    refreshed = true;
    rerender(createGrid({ refreshToken: 1 }));
    // The other tile's new count arrives with the failed one
    await screen.findByRole("button", { name: "2 Late" });

    expect(screen.getByRole("button", { name: "3 Open" })).toBeInTheDocument();
  });

  it("does not count again for tiles that count the same, such as with a new label", async () => {
    stubServer();
    const { rerender } = renderGrid();
    await screen.findByRole("button", { name: "3 Open" });

    rerender(createGrid({ tiles: TILES.map(tile => ({ ...tile, label: `${tile.label} now` })) }));
    await screen.findByRole("button", { name: "3 Open now" });
    await settleResponses();

    expect(getCountRequests()).toHaveLength(TILES.length);
  });

  it("shows no earlier count while tiles that count something else are counted", async () => {
    stubServer(status => (status === "reopened" ? new Promise<Response>(() => undefined)
      : getCountResponse(COUNTS[status ?? ""])));
    const { rerender } = renderGrid();
    await screen.findByRole("button", { name: "3 Open" });

    rerender(createGrid({ tiles: [ { ...TILES[0], filters: [ { name: "status", value: "reopened" } ] }, TILES[1] ] }));

    expect(await screen.findByRole("button", { name: "Open" })).toHaveAttribute("aria-busy", "true");
  });

  it("counts again when the user retries the grid", async () => {
    let failing = true;
    stubFetch(({ url }) => (isCountRequest(url) ? getCountResponse(COUNTS[getCountedStatus(url) ?? ""])
      : failing ? jsonResponse({}, 503) : getListResponse(url)));
    renderGrid();
    await screen.findByRole("button", { name: "3 Open" });

    failing = false;
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));

    await waitFor(() => expect(getCountRequests()).toHaveLength(2 * TILES.length));
    expect(await screen.findByText("Listing @me")).toBeInTheDocument();
  });

  it("reads another homepage, and only entities with a matching descendant, when asked to", async () => {
    stubServer();

    renderGrid({ homepage: "/Elsewhere", childFilter: { type: "test:Review", filters: [] } });
    await screen.findByRole("button", { name: "3 Open" });

    expect(getServerRequests().every(url => url.startsWith("/Elsewhere.paginate.json")
      && getSearchParams(url).get("childType") === "test:Review")).toBe(true);
  });

  it("names a type nobody registered, and counts nothing", () => {
    stubServer();

    renderGrid({ entityType: "test/Unregistered" });

    expect(screen.getByText("Unknown entity type: test/Unregistered")).toBeInTheDocument();
    expect(getServerRequests()).toEqual([]);
  });
});
