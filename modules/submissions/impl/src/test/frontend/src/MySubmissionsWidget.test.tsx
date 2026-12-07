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

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import { LocationProbe, probedPath } from "@iap/frontend-commons/location.fixture";
import MySubmissionsWidget from "@iap/submissions/MySubmissionsWidget";
import { tagAware } from "@iap/tags/tagDefinitions.fixture";

// The extension the dashboard hands the widget, which is where its title and subtitle come from
const EXTENSION = {
  "ext:name": "Submissions",
  "ext:subtitle": "The submissions you created",
};

const SUBMISSION_PATH = "/Submissions/ab/cd/ef/0a1b2c3d-0000-0000-0000-000000000000";

const ROW = {
  "@path": SUBMISSION_PATH,
  "@name": "0a1b2c3d-0000-0000-0000-000000000000",
  "title": "Test my drug",
  "tags": ["in-review"],
  "schema": { "@path": "/Schemas/ClinicalTrial", "title": "Clinical trial" },
  "schemaVersion": { "@path": "/Schemas/ClinicalTrial/1.0", "@name": "1.0", "version": "1.0" },
  "jcr:created": "2026-07-01T10:00:00.000-04:00",
  "jcr:lastModified": "2026-07-02T10:00:00.000-04:00",
};

const SCHEMAS = {
  timeOffRequest: {
    "jcr:primaryType": "sch:Schema",
    "@path": "/Schemas/timeOffRequest",
    "@name": "timeOffRequest",
    "title": "Time off request",
    "v1": {
      "jcr:primaryType": "sch:SchemaVersion",
      "@path": "/Schemas/timeOffRequest/v1",
      "@name": "v1",
      "version": "1.0",
      "tags": ["active"],
    },
  },
};

function inRouter({ children }: { children: React.ReactNode }) {
  return (
    <NoticeProvider>
      <MemoryRouter>
        {children}
        <LocationProbe />
      </MemoryRouter>
    </NoticeProvider>
  );
}

// Two kinds of submission open, for the submitter to choose between
const TWO_KINDS = { ...SCHEMAS, trip: { ...SCHEMAS.timeOffRequest, "@path": "/Schemas/trip", "@name": "trip",
  "title": "Business trip", "v1": { ...SCHEMAS.timeOffRequest.v1, "@path": "/Schemas/trip/v1" } } };

function page(rows: unknown[]) {
  return { rows, offset: 0, limit: 5, returnedrows: rows.length, totalrows: rows.length, totalIsApproximate: false };
}

// A fetch covering everything the widget and the controls inside it ask for. The listing, the
// schemas on offer, the POST that raises a submission, and the two DELETEs: the dry run the
// confirmation is built from, then the deletion itself.
function stubWidgetServer(options: { rows?: unknown[]; creates?: boolean; schemas?: unknown } = {}) {
  const { rows = [], creates = true, schemas = SCHEMAS } = options;
  return stubFetch(request => {
    if (request.method === "DELETE") {
      return jsonResponse(request.url.includes("dryRun=true")
        ? { "status.code": 200, "status": "dryRun", "executable": true, "items": [ SUBMISSION_PATH ] }
        : { "status.code": 200, "status": "archived", "archiveEntry": "/Archive/ab/cd/ef/entry" });
    }
    return request.url.startsWith("/Schemas") ? jsonResponse(schemas) : undefined;
  }, {
    "POST /Submissions.create.json": creates
      ? jsonResponse({ status: "created", path: SUBMISSION_PATH }, 201)
      : jsonResponse({ status: "completed" }),
  }, tagAware(page(rows)));
}

describe("MySubmissionsWidget", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists the current user's submissions with the schema and status columns", async () => {
    const fetchMock = stubWidgetServer({ rows: [ ROW ] });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    expect(screen.getByText("Clinical trial 1.0")).toBeInTheDocument();
    // The lifecycle tag, displayed per its /Tags definition
    expect(await screen.findByText("In review")).toBeInTheDocument();

    const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
    expect(url.pathname).toBe("/Submissions.paginate.json");
    expect(url.searchParams.getAll("fieldName")).toEqual(["createdBy"]);
    expect(url.searchParams.getAll("fieldValue")).toEqual(["@me"]);
    // The most recently modified first
    expect(url.searchParams.get("sortBy")).toBe("jcr:lastModified");
    expect(url.searchParams.get("descending")).toBe("true");
  });

  it("draws its own header, so the action sits on the title's line", async () => {
    stubWidgetServer();

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByRole("heading", { name: "Submissions" })).toBeInTheDocument();
    expect(screen.getByText("The submissions you created")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New submission/ })).toBeInTheDocument();
  });

  it("offers the actions on each row, and re-reads the listing once one is deleted", async () => {
    const fetchMock = stubWidgetServer({ rows: [ ROW ] });
    const listings = () =>
      fetchMock.mock.calls.filter(([ url ]) => url.includes(".paginate.json")).length;

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await screen.findByText("Test my drug");

    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();

    const before = listings();
    await userEvent.click(screen.getByRole("button", { name: /^Delete/ }));
    // Scoped to the confirmation, whose own button is also called Delete
    const confirmation = within(await screen.findByRole("dialog"));
    await userEvent.click(confirmation.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(listings()).toBeGreaterThan(before));
  });

  it("raises a new submission at once when only one kind is open, and opens it", async () => {
    const fetchMock = stubWidgetServer();

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await waitFor(() => expect(fetchMock.mock.calls.some(([ url ]) => url.startsWith("/Schemas"))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: /New submission/ }));

    await waitFor(() => expect(probedPath()).toBe(SUBMISSION_PATH));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks which kind to raise when several are open, and opens the one raised", async () => {
    stubWidgetServer({ schemas: TWO_KINDS });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await raiseOne();

    await waitFor(() => expect(probedPath()).toBe(SUBMISSION_PATH));
  });

  it("says when a submission could not be raised", async () => {
    const fetchMock = stubFetch(request => (request.url.startsWith("/Schemas") ? jsonResponse(SCHEMAS) : undefined),
      { "POST /Submissions.create.json": jsonResponse({ error: "Closed for the holidays" }, 403) },
      tagAware(page([])));

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await waitFor(() => expect(fetchMock.mock.calls.some(([ url ]) => url.startsWith("/Schemas"))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: /New submission/ }));

    expect(await screen.findByText("Closed for the holidays")).toBeInTheDocument();
  });

  it("stays on the dashboard when the engine created nothing to open, and re-reads the listing", async () => {
    const fetchMock = stubWidgetServer({ creates: false, schemas: TWO_KINDS });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    // The list's own readings, not the counts of the standings over it
    const listings = () => fetchMock.mock.calls
      .filter(call => call[0].startsWith("/Submissions.paginate.json") && !call[0].includes("limit=1&")).length;
    await waitFor(() => expect(listings()).toBe(1));

    await raiseOne();

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(probedPath()).toBe("/");
    await waitFor(() => expect(listings()).toBe(2));
  });

  it("counts where the submissions stand, and lists only those of the standing chosen", async () => {
    const fetchMock = stubWidgetServer({ rows: [ ROW ] });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    const waiting = await screen.findByRole("button", { name: /Waiting on you/ });
    expect(screen.getByRole("group", { name: "Where your submissions stand" })).toBeInTheDocument();
    await userEvent.click(waiting);

    expect(waiting).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(fetchMock.mock.calls.some(([ url ]) => {
      const asked = new URL(url, "http://localhost").searchParams;
      return asked.get("limit") !== "1" && asked.getAll("fieldValue").includes("changes-requested");
    })).toBe(true));
    await userEvent.click(waiting);
    expect(waiting).toHaveAttribute("aria-pressed", "false");
  });

  it("renders without a title when the dashboard passes no extension", async () => {
    stubWidgetServer();

    render(<MySubmissionsWidget />, { wrapper: inRouter });

    expect(await screen.findByRole("button", { name: /New submission/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});

async function raiseOne() {
  await userEvent.click(screen.getByRole("button", { name: /New submission/ }));
  // Scoped to the dialog: the grid behind it has a "Title" column, whose own menu button would
  // otherwise match too
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.click(dialog.getAllByRole("radio")[0]);
  await userEvent.click(dialog.getByRole("button", { name: "Create" }));
}
