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

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import CategoryManager from "@iap/categories/CategoryManager";
import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, sentRequests, stubFailingFetch, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import type { FetchRoute, FetchRoutes } from "@iap/frontend-commons/fetch.fixture";

// The events the category workflows accept on an open category, and on one retired by itself
const OPEN = [ "create", "update", "move", "retire" ];
const RETIRED_HERE = [ "create", "update", "move", "activate" ];

// A tree with a branch (whose deletion must be blocked), a bound leaf, and a retired category.
const treeJson = {
  "jcr:primaryType": "cat:CategoriesHomepage",
  "Retrospective": {
    "jcr:primaryType": "cat:Category",
    "@name": "Retrospective",
    "@events": OPEN,
    "label": "Retrospective studies",
    "description": "Existing data or specimens only.",
    "RetrospectiveData": {
      "jcr:primaryType": "cat:Category",
      "@name": "RetrospectiveData",
      "@events": OPEN,
      "label": "Retrospective Data Studies",
      "schemaVersion": {
        "jcr:primaryType": "sch:SchemaVersion",
        "version": "1.0",
        "@path": "/Schemas/basic/1.0",
      },
    },
  },
  "Paper": {
    "jcr:primaryType": "cat:Category",
    "@name": "Paper",
    "@events": RETIRED_HERE,
    "label": "Paper submissions",
    "tags": ["retired"],
  },
};

// A server that answers every request with the tree, or the schema list, unless one of `overrides`
// answers it first. A test singles out one step of a save that way.
const stubServer = (...overrides: (FetchRoutes | FetchRoute)[]) => stubFetch(...overrides, request =>
  jsonResponse(request.url.startsWith("/Schemas") ? { "jcr:primaryType": "sch:SchemasHomepage" } : treeJson));

const FORBIDDEN = new Response(null, { status: 403, statusText: "Forbidden" });

// Refuses every move, whatever is moved
const refusingMoves: FetchRoute = request => request.url.endsWith(".move.json") ? FORBIDDEN.clone() : undefined;

afterEach(() => vi.unstubAllGlobals());

const renderManager = () => render(<MemoryRouter><CategoryManager /></MemoryRouter>, { wrapper: NoticeProvider });

describe("CategoryManager", () => {
  it("renders the loaded tree, marking retired and bound categories and blocking a branch's deletion", async () => {
    stubServer();
    renderManager();

    expect(await screen.findByText("Retrospective studies")).toBeInTheDocument();
    expect(screen.getByText("Retrospective Data Studies")).toBeInTheDocument();
    expect(screen.getByText("Paper submissions")).toBeInTheDocument();
    expect(screen.getByText("Existing data or specimens only.")).toBeInTheDocument();
    expect(screen.getByText("Retired")).toBeInTheDocument();
    expect(screen.getByText("Schema: basic v1.0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Retrospective studies" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Paper submissions" })).toBeEnabled();
  });

  it("opens the creation dialog from the main action", async () => {
    stubServer();
    renderManager();
    await screen.findByText("Retrospective studies");

    fireEvent.click(screen.getByRole("button", { name: "New category" }));

    expect(await screen.findByRole("heading", { name: "New category" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Label/)).toBeInTheDocument();
  });

  // The workflow events the manager sent to a node: a reload follows every write, so the order of the
  // calls says little.
  const eventsSent = (path: string, event: string) =>
    sentRequests().filter(request => request.method === "POST" && request.url === `${path}.${event}.json`);

  // What the first such event carried
  const paramsOf = (path: string, event: string) => eventsSent(path, event)[0]?.params;

  // Every request that was not a read
  const writes = () => sentRequests().filter(request => request.method !== "GET");

  describe("saving a category", () => {
    it("creates one under the parent the tree row names, leaving an unbound parent's fields alone", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");

      fireEvent.click(screen.getByRole("button", { name: "Add subcategory to Paper submissions" }));
      fireEvent.change(await screen.findByLabelText(/Label/), { target: { value: "Posters" } });
      expect(screen.queryByText(/will lose its schema version/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Create" }));

      await waitFor(() => { expect(eventsSent("/Categories/Paper", "create")).toHaveLength(1); });
      expect(paramsOf("/Categories/Paper", "create")?.get("patch")).toContain('"label":"Posters"');
      expect(eventsSent("/Categories/Paper", "update")).toHaveLength(0);
    });

    it("frees the parent's schema version before giving it a subcategory", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Retrospective Data Studies");

      fireEvent.click(screen.getByRole("button", { name: "Add subcategory to Retrospective Data Studies" }));
      expect(await screen.findByText(/will lose its schema version/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Chart reviews" } });
      fireEvent.click(screen.getByRole("button", { name: "Create" }));

      const parent = "/Categories/Retrospective/RetrospectiveData";
      await waitFor(() => { expect(eventsSent(parent, "create")).toHaveLength(1); });
      expect(paramsOf(parent, "update")?.get("patch")).toBe('{"schemaVersion":null}');
      const sent = sentRequests();
      const unbound = sent.findIndex(request => request.url === `${parent}.update.json`);
      const created = sent.findIndex(request => request.url === `${parent}.create.json`);
      expect(unbound).toBeGreaterThanOrEqual(0);
      expect(unbound).toBeLessThan(created);
    });

    it("updates one in place when its parent is unchanged", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");

      fireEvent.click(screen.getByRole("button", { name: "Edit Paper submissions" }));
      fireEvent.change(await screen.findByLabelText(/Label/), { target: { value: "Paper forms" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => { expect(eventsSent("/Categories/Paper", "update")).toHaveLength(1); });
      expect(paramsOf("/Categories/Paper", "update")?.get("patch")).toContain('"label":"Paper forms"');
      expect(eventsSent("/Categories/Paper", "move")).toHaveLength(0);
    });

    it("moves one when a different parent is picked", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");
      fireEvent.click(screen.getByRole("button", { name: "Edit Paper submissions" }));

      // Re-parent it under the other top-level category
      fireEvent.mouseDown(await screen.findByRole("combobox", { name: /Parent category/ }));
      fireEvent.click(await screen.findByRole("option", { name: "Retrospective studies" }));
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => { expect(eventsSent("/Categories/Paper", "move")).toHaveLength(1); });
      expect(paramsOf("/Categories/Paper", "move")?.get("parent")).toBe("/Categories/Retrospective");
    });

    it("says so when the fields were saved but the move was refused", async () => {
      stubServer(refusingMoves);
      renderManager();
      await screen.findByText("Paper submissions");
      fireEvent.click(screen.getByRole("button", { name: "Edit Paper submissions" }));
      fireEvent.change(await screen.findByLabelText(/Label/), { target: { value: "Paper forms" } });
      fireEvent.mouseDown(screen.getByRole("combobox", { name: /Parent category/ }));
      fireEvent.click(await screen.findByRole("option", { name: "Retrospective studies" }));

      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      const dialog = await screen.findByRole("dialog");
      expect(await within(dialog).findByText(
        "The changes were saved, but the category could not be moved to Retrospective studies"
      )).toBeInTheDocument();
      // The fields were saved
      expect(paramsOf("/Categories/Paper", "update")?.get("patch")).toContain('"label":"Paper forms"');
    });

    it("closes the dialog without saving anything when cancelled", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");
      fireEvent.click(screen.getByRole("button", { name: "Edit Paper submissions" }));
      await screen.findByLabelText(/Label/);

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await waitFor(() => { expect(screen.queryByLabelText(/Label/)).not.toBeInTheDocument(); });
      expect(writes()).toHaveLength(0);
    });
  });

  describe("acting on a row", () => {
    it("retires a category once the retirement is confirmed", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Retrospective studies");

      fireEvent.click(screen.getByRole("button", { name: "Retire Retrospective studies" }));

      // The row action only asks
      expect(await screen.findByRole("heading", { name: "Retire Retrospective studies?" })).toBeInTheDocument();
      expect(screen.getByText(/no longer be available for new submissions/)).toBeInTheDocument();
      expect(writes()).toHaveLength(0);

      fireEvent.click(screen.getByRole("button", { name: "Retire" }));

      await waitFor(() => { expect(eventsSent("/Categories/Retrospective", "retire")).toHaveLength(1); });
    });

    it("abandons a retirement that is called off", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Retrospective studies");
      fireEvent.click(screen.getByRole("button", { name: "Retire Retrospective studies" }));
      await screen.findByRole("button", { name: "Retire" });

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await waitFor(() => {
        expect(screen.queryByRole("button", { name: "Retire" })).not.toBeInTheDocument();
      });
      expect(writes()).toHaveLength(0);
    });

    it("reopens a retired category without asking", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");

      fireEvent.click(screen.getByRole("button", { name: "Reopen Paper submissions" }));

      await waitFor(() => {
        expect(eventsSent("/Categories/Paper", "activate")).toHaveLength(1);
      });
    });

    it("reorders a category among its siblings", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");

      fireEvent.click(screen.getByRole("button", { name: "Move Paper submissions up" }));

      await waitFor(() => {
        expect(paramsOf("/Categories/Paper", "move")?.get("before")).toBe("Retrospective");
      });
    });

    it("deletes a category once the deletion is confirmed", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");
      fireEvent.click(screen.getByRole("button", { name: "Delete Paper submissions" }));

      fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

      await waitFor(() => {
        expect(sentRequests().filter(request =>
          request.method === "DELETE" && request.url === "/Categories/Paper")).toHaveLength(1);
      });
    });

    it("retires a category that could not be deleted, having said why", async () => {
      // The deletion endpoint refuses, naming what refers to the category
      stubServer({
        "DELETE /Categories/Retrospective/RetrospectiveData": jsonResponse({
          "status": "referenced",
          "status.message": "This item is referenced in 2 submissions (S-1, S-2).",
        }, 409),
      });
      renderManager();
      await screen.findByText("Retrospective Data Studies");
      fireEvent.click(screen.getByRole("button", { name: "Delete Retrospective Data Studies" }));
      fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

      expect(await screen.findByText(/referenced in 2 submissions/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Retire instead" }));

      await waitFor(() => {
        expect(eventsSent("/Categories/Retrospective/RetrospectiveData", "retire")).toHaveLength(1);
      });
    });

    it("abandons a deletion that is called off", async () => {
      stubServer();
      renderManager();
      await screen.findByText("Paper submissions");
      fireEvent.click(screen.getByRole("button", { name: "Delete Paper submissions" }));
      await screen.findByRole("button", { name: "Delete" });

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await waitFor(() => {
        expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
      });
      expect(writes()).toHaveLength(0);
    });
  });

  describe("when something goes wrong", () => {
    it("names what did not happen when a row action is refused, and lets the report be dismissed", async () => {
      stubServer(refusingMoves);
      renderManager();
      await screen.findByText("Paper submissions");

      fireEvent.click(screen.getByRole("button", { name: "Move Paper submissions up" }));

      const notice = await screen.findByRole("alert");
      // "Up", since moving to another parent is a move too
      expect(notice).toHaveTextContent("Paper submissions could not be moved up");
      expect(notice).toHaveTextContent("You do not have permission to do this. (HTTP 403)");
      // A notice, not a dialog
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

      await waitFor(() => { expect(screen.queryByRole("alert")).not.toBeInTheDocument(); });

      fireEvent.click(screen.getByRole("button", { name: "Move Retrospective studies down" }));

      expect(await screen.findByRole("alert"))
        .toHaveTextContent("Retrospective studies could not be moved down");
    });

    it("offers the refused action again until a retry carries it through", async () => {
      stubServer();
      const fetchMock = vi.mocked(fetch);
      renderManager();
      await screen.findByText("Paper submissions");
      // What fetch rejects with when the request never completes
      fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      fireEvent.click(screen.getByRole("button", { name: "Reopen Paper submissions" }));

      const notice = await screen.findByRole("alert");
      expect(notice).toHaveTextContent("Paper submissions could not be reopened");
      expect(notice).toHaveTextContent("The server could not be reached");
      expect(notice).not.toHaveTextContent("Failed to fetch");

      // The retry fails too, and the notice comes back
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      await waitFor(() => {
        expect(eventsSent("/Categories/Paper", "activate")).toHaveLength(2);
      });
      expect(await screen.findByRole("alert")).toHaveTextContent("Paper submissions could not be reopened");

      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      await waitFor(() => {
        expect(eventsSent("/Categories/Paper", "activate")).toHaveLength(3);
      });
      await waitFor(() => { expect(screen.queryByRole("alert")).not.toBeInTheDocument(); });
    });

    it("offers no retry of an action the workflow refused", async () => {
      stubServer({
        "POST /Categories/Paper.move.json": jsonResponse({ error: "There is nothing called Gone to go before." }, 400),
      });
      renderManager();
      await screen.findByText("Paper submissions");

      fireEvent.click(screen.getByRole("button", { name: "Move Paper submissions up" }));

      const notice = await screen.findByRole("alert");
      expect(notice).toHaveTextContent("There is nothing called Gone to go before.");
      expect(within(notice).queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    });

    it("reports a refused retirement inside the dialog that asked for it", async () => {
      stubServer({ "POST /Categories/Retrospective.retire.json": FORBIDDEN });
      renderManager();
      await screen.findByText("Retrospective studies");
      fireEvent.click(screen.getByRole("button", { name: "Retire Retrospective studies" }));

      fireEvent.click(await screen.findByRole("button", { name: "Retire" }));

      // Reported inside the dialog, which stays open
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText(/You do not have permission/)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Retire Retrospective studies?" })).toBeInTheDocument();
      // And not as a notice over the tree
      expect(screen.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
    });

    it("reports a tree that could not be loaded, in place", async () => {
      stubFailingFetch(500);

      renderManager();

      const report = await screen.findByRole("alert");
      expect(report).toHaveTextContent("The categories could not be loaded");
      expect(report).toHaveTextContent("500");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("reloads the tree when the load failure's Retry is used", async () => {
      stubFailingFetch(500);
      renderManager();
      await screen.findByRole("alert");

      // The next attempt succeeds
      stubServer();
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));

      expect(await screen.findByText("Retrospective studies")).toBeInTheDocument();
      await waitFor(() => { expect(screen.queryByRole("alert")).not.toBeInTheDocument(); });
    });

    it("invites the first category when there are none", async () => {
      stubFetch(() => jsonResponse({ "jcr:primaryType": "cat:CategoriesHomepage" }));

      renderManager();

      expect(await screen.findByText(/No categories are defined yet/)).toBeInTheDocument();
    });
  });
});
