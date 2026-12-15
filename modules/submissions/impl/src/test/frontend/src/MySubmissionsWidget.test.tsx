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

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, sentRequests, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import type { FetchMock } from "@iap/frontend-commons/fetch.fixture";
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

// Whether a request is the list's own reading, not the count of one standing over it, which asks for no rows
const isListing = (url: string) => {
  const asked = new URL(url, "http://localhost");
  return asked.pathname === "/Submissions.paginate.json" && asked.searchParams.get("limit") !== "0";
};

function page(rows: unknown[]) {
  return { rows, offset: 0, limit: 5, returnedrows: rows.length, totalrows: rows.length, totalIsApproximate: false };
}

// A fetch covering everything the widget and the controls inside it ask for. The listing, the
// schemas on offer, the POST that raises a submission, and the deletion: the dry run the
// confirmation is built from, then the delete event.
function stubWidgetServer(options: { rows?: unknown[]; creates?: boolean } = {}) {
  const { rows = [], creates = true } = options;
  return stubFetch(request => {
    return request.url.startsWith("/Schemas") ? jsonResponse(SCHEMAS) : undefined;
  }, {
    [`GET ${SUBMISSION_PATH}.deletion.json`]:
      jsonResponse({ "status.code": 200, "status": "dryRun", "executable": true, "items": [ SUBMISSION_PATH ] }),
    [`POST ${SUBMISSION_PATH}.delete.json`]: jsonResponse({ status: "completed" }),
    "POST /Submissions.create.json": creates
      ? jsonResponse({ status: "created", path: SUBMISSION_PATH }, 201)
      : jsonResponse({ status: "completed" }),
  }, tagAware(page(rows)));
}

describe("MySubmissionsWidget", () => {
  beforeEach(() => {
    // The dashboard's tour, taken already, so that it does not open over every test
    window.localStorage.setItem("iap.tour.dashboard", "true");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("lists the current user's submissions with the schema and status columns", async () => {
    const fetchMock = stubWidgetServer({ rows: [ ROW ] });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    expect(screen.getByText("Clinical trial 1.0")).toBeInTheDocument();
    // The lifecycle tag, displayed per its /Tags definition, in the list rather than on the standing of that name
    expect(await within(screen.getByRole("grid")).findByText("In review")).toBeInTheDocument();

    const listing = fetchMock.mock.calls.map(([ called ]) => called).find(isListing);
    const url = new URL(listing ?? "", "http://localhost");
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
    expect(sentRequests().filter(request =>
      request.method === "POST" && request.url === `${SUBMISSION_PATH}.delete.json`)).toHaveLength(1);
  });

  it("opens the submission raised in its editor", async () => {
    const fetchMock = stubWidgetServer();

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await raiseOne(fetchMock);

    await waitFor(() => expect(probedPath()).toBe(`${SUBMISSION_PATH}.edit`));
  });

  it("stays on the dashboard when the engine created nothing to open, and re-reads the listing", async () => {
    const fetchMock = stubWidgetServer({ creates: false });
    const listings = () => fetchMock.mock.calls.filter(([ url ]) => isListing(url)).length;

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await waitFor(() => expect(listings()).toBe(1));
    await raiseOne(fetchMock);

    await waitFor(() => expect(listings()).toBe(2));
    expect(probedPath()).toBe("/");
  });

  it("counts where the submissions stand, and lists only those of the standing chosen", async () => {
    const fetchMock = stubWidgetServer({ rows: [ ROW ] });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    const waiting = await screen.findByRole("button", { name: /Waiting on you/ });
    expect(screen.getByRole("group", { name: "Where the submissions stand" })).toBeInTheDocument();
    // Each standing is counted without any of its rows, since the server counts only 100 pages of them
    const counted = (tag: string) => fetchMock.mock.calls.some(([ url ]) => {
      const asked = new URL(url, "http://localhost").searchParams;
      return asked.get("limit") === "0" && asked.getAll("fieldValue").includes(tag);
    });
    expect([ "draft", "changes-requested", "in-review", "approved" ].every(counted)).toBe(true);

    await userEvent.click(waiting);
    expect(waiting).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(fetchMock.mock.calls.some(([ url ]) => isListing(url)
      && new URL(url, "http://localhost").searchParams.getAll("fieldValue").includes("changes-requested"))).toBe(true));

    await userEvent.click(waiting);
    expect(waiting).toHaveAttribute("aria-pressed", "false");
  });

  it("lists every submission when the standings cannot be counted", async () => {
    stubFetch(request => (new URL(request.url, "http://localhost").searchParams.get("limit") === "0"
      ? jsonResponse({ error: "Unavailable" }, 503) : undefined), {}, tagAware(page([ ROW ])));

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("group", { name: "Where the submissions stand" })).not.toBeInTheDocument());
  });

  it("shows where the standings go before they are counted, so that the list stays in place", async () => {
    stubFetch(request => (new URL(request.url, "http://localhost").searchParams.get("limit") === "0"
      ? new Promise<Response>(() => undefined) : undefined), {}, tagAware(page([ ROW ])));

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "– Drafts" })).toBeInTheDocument();
  });

  it("shows what each reviewer group approved so far", async () => {
    stubWidgetServer({ rows: [ { ...ROW, tags: [ "in-review" ] } ] });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByRole("columnheader", { name: "Approvals" })).toBeInTheDocument();
  });

  it("offers the dashboard's tour again", async () => {
    stubWidgetServer();

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByRole("button", { name: "Take the tour of this screen" })).toBeInTheDocument();
  });

  it("renders without a title when the dashboard passes no extension", async () => {
    stubWidgetServer();

    render(<MySubmissionsWidget />, { wrapper: inRouter });

    expect(await screen.findByRole("button", { name: /New submission/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});

describe("MySubmissionsWidget, as the extension sets it up", () => {
  // The submitter's widget of an instance with one kind of submission
  const FRONT_DOOR = {
    ...EXTENSION,
    "ext:schema": "/Schemas/frontDoor/v1",
    "ext:columns": [ "title", "tags", "approvals", "updated", "actions" ],
    "ext:emptyTitle": "Get an authorization moving",
    "ext:emptyText": "You haven't submitted a study yet.",
    "ext:startName": "Start a study",
    "ext:startHint": "Have your study protocol ready to upload.",
    "ext:readMoreURL": "/about",
  };
  // The navigator's widget, listing every study submitted
  const STUDIES = {
    "ext:name": "Studies",
    "ext:subtitle": "Every study submitted at the institution",
    "ext:scope": "submitted",
    "ext:standingTags": [ "submitted", "in-review", "changes-requested", "approved" ],
    "ext:standingLabels": [ "New", "In review", "Changes requested", "Approved" ],
    "ext:columns": [ "title", "submittedBy", "tags", "approvals", "updated" ],
    "ext:emptyTitle": "No studies have been submitted yet",
    "ext:emptyText": "Studies show up here as soon as a research team submits one.",
  };

  // A server holding `rows`, counted as many as they are in every standing
  function stubServer(rows: unknown[]) {
    return stubFetch({ "POST /Submissions.create.json": jsonResponse({ status: "created", path: SUBMISSION_PATH }, 201) },
      request => (request.url.startsWith("/Schemas") ? jsonResponse(SCHEMAS) : undefined), tagAware(page(rows)));
  }
  const headers = () => screen.getAllByRole("columnheader").map(header => header.textContent);
  const asked = (url: string) => new URL(url, "http://localhost").searchParams;

  beforeEach(() => {
    window.localStorage.setItem("iap.tour.dashboard", "true");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("tells how long ago a submission changed, with the date under the pointer", async () => {
    const changed = new Date(Date.now() - 2 * 3_600_000).toISOString();
    stubWidgetServer({ rows: [ { ...ROW, "jcr:lastModified": changed } ] });

    render(<MySubmissionsWidget extension={{ ...EXTENSION, "ext:columns": [ "title", "updated" ] }} />,
      { wrapper: inRouter });

    expect((await screen.findByText("2 hours ago")).title).toContain(String(new Date(changed).getFullYear()));
  });

  it("opens a submission from its title, once", async () => {
    stubWidgetServer({ rows: [ ROW ] });

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    const title = await screen.findByRole("link", { name: "Test my drug" });
    expect(title).toHaveAttribute("href", SUBMISSION_PATH);
    await userEvent.click(title);

    expect(probedPath()).toBe(SUBMISSION_PATH);
  });

  it("leaves out the list's toolbar when told to", async () => {
    stubWidgetServer({ rows: [ ROW ] });

    const { unmount } = render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });
    await screen.findByText("Test my drug");
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    unmount();

    render(<MySubmissionsWidget extension={{ ...EXTENSION, "ext:hideToolbar": true }} />, { wrapper: inRouter });
    await screen.findByText("Test my drug");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("shows the columns it names, in their order", async () => {
    stubServer([ ROW ]);

    render(<MySubmissionsWidget extension={FRONT_DOOR} />, { wrapper: inRouter });
    await screen.findByText("Test my drug");

    expect(headers()).toEqual([ "Title", "Status", "Approvals", "Updated", "Actions" ]);
  });

  it("raises a submission of the schema it names, with no kind to choose", async () => {
    const fetchMock = stubServer([ ROW ]);

    render(<MySubmissionsWidget extension={FRONT_DOOR} />, { wrapper: inRouter });
    await userEvent.click(await screen.findByRole("button", { name: /New submission/ }));

    await waitFor(() => expect(probedPath()).toBe(`${SUBMISSION_PATH}.edit`));
    const [ , init ] = fetchMock.mock.calls.find(([ url ]) => url === "/Submissions.create.json")!;
    expect((init?.body as URLSearchParams).get("schemaVersion")).toBe("/Schemas/frontDoor/v1");
  });

  it("greets somebody with nothing submitted with a way to start, in place of the standings and the list",
    async () => {
      const fetchMock = stubServer([]);

      render(<MySubmissionsWidget extension={FRONT_DOOR} />, { wrapper: inRouter });

      expect(await screen.findByText("Get an authorization moving")).toBeInTheDocument();
      expect(screen.getByText("You haven't submitted a study yet.")).toBeInTheDocument();
      expect(screen.getByText("Have your study protocol ready to upload.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Read more about the process" })).toHaveAttribute("href", "/about");
      expect(screen.queryByRole("group", { name: "Where the submissions stand" })).not.toBeInTheDocument();
      expect(screen.queryByRole("grid")).not.toBeInTheDocument();
      // Start is the one way to raise a submission
      expect(screen.queryByRole("button", { name: /New submission/ })).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Start a study" }));
      await waitFor(() => expect(probedPath()).toBe(`${SUBMISSION_PATH}.edit`));
      expect(fetchMock).toHaveBeenCalledWith("/Submissions.create.json", expect.anything());
    });

  it("shows neither the list nor the greeting until it knows which, then the list if it cannot", async () => {
    let answer: (response: Response) => void = () => undefined;
    const counting = new Promise<Response>(resolve => {
      answer = resolve;
    });
    stubFetch(request => (request.url.startsWith("/Schemas") ? jsonResponse(SCHEMAS) : undefined),
      request => (request.url.startsWith("/Submissions.paginate.json") && !isListing(request.url) ? counting
        : undefined), tagAware(page([])));

    render(<MySubmissionsWidget extension={FRONT_DOOR} />, { wrapper: inRouter });
    await act(() => new Promise<void>(resolve => { setTimeout(resolve, 20); }));

    expect(screen.getByRole("heading", { name: "Submissions" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.queryByText("Get an authorization moving")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New submission/ })).not.toBeInTheDocument();

    answer(jsonResponse({}, 500));
    expect(await screen.findByRole("grid")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New submission/ })).toBeInTheDocument();
  });

  it("tours an empty list from its Start button, when asked to", async () => {
    stubServer([]);
    // jsdom lays nothing out and scrolls nothing, and the tour points only at what shows, scrolled into view
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 40));
    Element.prototype.scrollIntoView = vi.fn();

    render(<MySubmissionsWidget extension={FRONT_DOOR} />, { wrapper: inRouter });
    await userEvent.click(await screen.findByRole("button", { name: "Take the tour" }));

    expect(await screen.findByText(/Starts your first submission/)).toBeInTheDocument();
  });

  it("keeps the list's own empty message when the extension words no greeting", async () => {
    stubServer([]);

    render(<MySubmissionsWidget extension={EXTENSION} />, { wrapper: inRouter });

    expect(await screen.findByText("No submissions")).toBeInTheDocument();
  });

  it("lists every submitted study for a navigator, counted where they stand, drafts left out", async () => {
    const fetchMock = stubServer([ { ...ROW, createdBy: "jdoe" } ]);

    render(<MySubmissionsWidget extension={STUDIES} />, { wrapper: inRouter });

    expect(await screen.findByText("jdoe")).toBeInTheDocument();
    expect(headers()).toEqual([ "Title", "Submitted by", "Status", "Approvals", "Updated" ]);
    expect(screen.getByRole("button", { name: /^\d+ New$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Changes requested/ })).toBeInTheDocument();
    // Neither raising a study nor touring the user's own submissions
    expect(screen.queryByRole("button", { name: /New submission/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take the tour of this screen" })).not.toBeInTheDocument();

    const listing = asked(fetchMock.mock.calls.map(([ url ]) => url).find(isListing)!);
    // Those in none of the standings too, such as one refused
    expect(listing.getAll("fieldName")).toEqual([ "tags" ]);
    expect(listing.getAll("fieldComparator")).toEqual([ "<>" ]);
    expect(listing.getAll("fieldValue")).toEqual([ "draft" ]);
    // A standing's count asks for its tag alone, which no draft carries
    const counts = fetchMock.mock.calls.map(([ url ]) => asked(url)).filter(one => one.get("limit") === "0");
    expect(counts.some(one => one.getAll("fieldValue").join() === "submitted")).toBe(true);
    expect(counts.every(one => !one.getAll("fieldValue").includes("@me"))).toBe(true);
  });

  it("says when no study has been submitted yet, with nothing to start", async () => {
    stubServer([]);

    render(<MySubmissionsWidget extension={STUDIES} />, { wrapper: inRouter });

    expect(await screen.findByText("No studies have been submitted yet")).toBeInTheDocument();
    expect(screen.getByText("Studies show up here as soon as a research team submits one.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Start/ })).not.toBeInTheDocument();
  });

  it("takes a single standing served as a string, named by its tag when it has no label", async () => {
    stubServer([ ROW ]);

    render(<MySubmissionsWidget extension={{ ...STUDIES, "ext:standingTags": "approved", "ext:standingLabels": [],
      "ext:standingsWaiting": "approved" }} />, { wrapper: inRouter });

    expect(await screen.findByRole("button", { name: "1 approved" })).toBeInTheDocument();
  });
});

// With one kind open, the button raises a submission as soon as it knows so
async function raiseOne(fetchMock: FetchMock) {
  await waitFor(() => expect(fetchMock.mock.calls.some(([ url ]) => url.startsWith("/Schemas"))).toBe(true));
  await userEvent.click(screen.getByRole("button", { name: /New submission/ }));
}
