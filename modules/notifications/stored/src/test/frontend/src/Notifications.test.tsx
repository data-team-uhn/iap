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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import Notifications from "@iap/stored-notifications/Notifications";
import WhatsNewWidget from "@iap/stored-notifications/WhatsNewWidget";

const navigate = vi.fn();

vi.mock("react-router", async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  useNavigate: () => navigate,
}));

const doFetch = vi.fn();

vi.mock("@iap/frontend-commons/reLogin", async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  useAuthenticatedFetch: () => doFetch,
}));

// One row as the pagination servlet serializes it
function row(name: string, read: boolean | string, extras: Record<string, unknown> = {}) {
  return {
    "@path": `/Notifications/me/aa/bb/cc/${name}`,
    "@name": name,
    message: `Something happened to ${name}`,
    read,
    subject: `/Submissions/${name}`,
    "jcr:created": "2026-08-30T12:00:00.000Z",
    ...extras,
  };
}

function respond(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, url: "", json: () => Promise.resolve(body) };
}

function servesNotifications(rows: Record<string, unknown>[], unread?: number) {
  doFetch.mockImplementation((url: string) => {
    // The count is its own request, asking for one row and reading the total
    if (url.includes("fieldName=read")) {
      const total = unread ?? rows.filter(row => row.read !== true && row.read !== "true").length;
      return Promise.resolve(respond({ rows: [], offset: 0, limit: 1,
        returnedrows: 0, totalrows: total, totalIsApproximate: false }));
    }
    if (url.startsWith("/Notifications.paginate.json")) {
      return Promise.resolve(respond({ rows, offset: 0, limit: 100,
        returnedrows: rows.length, totalrows: rows.length, totalIsApproximate: false }));
    }
    if (url.endsWith(".markRead.json")) {
      // Marked as the server would, for the counts after
      const marked = rows.find(one => `${String(one["@path"])}.markRead.json` === url);
      if (marked) {
        marked.read = true;
      }
      return Promise.resolve(respond({ status: "ok" }));
    }
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
}

// The badge stays in the page, hidden, and keeps its last number while it fades out
const badgeHidden = () => expect(document.querySelector(".MuiBadge-badge")).toHaveClass("MuiBadge-invisible");

describe("Notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The bell's poll uses the plain fetch, and answers from the same server
    vi.stubGlobal("fetch", doFetch);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("shows how many notifications are unread", async () => {
    servesNotifications([row("one", false), row("two", "true"), row("three", false)]);

    render(<Notifications />);

    // The read one is sent as the string "true"
    expect(await screen.findByText("2")).toBeInTheDocument();
  });

  it("lists the notifications as served, those not read yet marked, reading none by opening", async () => {
    servesNotifications([row("one", false), row("two", true)]);
    render(<Notifications />);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    expect(await screen.findByText("Something happened to one")).toBeInTheDocument();
    expect(screen.getByText("Something happened to two")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1);
    expect(screen.queryByText("You're all caught up")).not.toBeInTheDocument();
    expect(doFetch.mock.calls.filter(([ url ]) => String(url).endsWith(".markRead.json"))).toHaveLength(0);
  });

  it("says when all are read, still listing them", async () => {
    servesNotifications([row("one", true)]);
    render(<Notifications />);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    expect(await screen.findByText("Something happened to one")).toBeInTheDocument();
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });

  it("marks them all read from its header, the badge too", async () => {
    servesNotifications([row("one", false), row("two", false)]);
    render(<Notifications />);
    expect(await screen.findByText("2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    expect(screen.queryAllByLabelText("Not read yet")).toHaveLength(0);
    badgeHidden();
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled());
    badgeHidden();
  });

  it("agrees with the What's new widget on what is read", async () => {
    servesNotifications([row("one", false), row("two", false)]);
    render(<><Notifications /><WhatsNewWidget /></>);
    expect(await screen.findByText("2")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    badgeHidden();
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled());
    badgeHidden();
  });

  it("asks only for the caller's own notifications", async () => {
    servesNotifications([ row("one", false) ]);

    render(<Notifications />);

    await waitFor(() => {
      expect(doFetch).toHaveBeenCalled();
    });
    const requested = doFetch.mock.calls.map(call => String(call[0]))
      .find(url => url.startsWith("/Notifications.paginate.json"));
    expect(requested).toContain("fieldName=recipient");
    expect(requested).toContain("fieldValue=%40me");
  });

  // The server counts 120 unread, more than the page holds
  it("shows the server's count, not what the page it fetched happens to hold", async () => {
    servesNotifications([ row("one", true), row("two", true) ], 120);

    render(<Notifications />);

    expect(await screen.findByText("99+")).toBeInTheDocument();
  });

  it("says so when there are no notifications", async () => {
    servesNotifications([]);
    render(<Notifications />);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    expect(await screen.findByText("You have no notifications")).toBeInTheDocument();
  });

  it("follows a notification to what it is about, which reads it", async () => {
    servesNotifications([row("one", false)]);
    render(<Notifications />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    fireEvent.click(await screen.findByText("Something happened to one"));

    expect(navigate).toHaveBeenCalledWith("/Submissions/one");
    expect(doFetch).toHaveBeenCalledWith("/Notifications/me/aa/bb/cc/one.markRead.json", { method: "POST" });
    await waitFor(() => {
      expect(screen.queryByText("Something happened to one")).not.toBeInTheDocument();
    });
  });

  it("cannot follow a notification about nothing", async () => {
    servesNotifications([row("one", true, { subject: undefined, "jcr:created": undefined })]);
    render(<Notifications />);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    const entry = await screen.findByText("Something happened to one");
    expect(entry.closest("[role=button]")).toHaveAttribute("aria-disabled", "true");
  });

  it("admits when the list cannot be loaded", async () => {
    doFetch.mockRejectedValue(new Error("the session expired"));
    render(<Notifications />);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

    expect(await screen.findByText("The notifications could not be loaded")).toBeInTheDocument();
  });

  it("keeps showing the list when only the read markers fail", async () => {
    doFetch.mockImplementation((url: string) => {
      if (url.startsWith("/Notifications.paginate.json")) {
        return Promise.resolve(respond({ rows: [row("one", false)], offset: 0, limit: 100,
          returnedrows: 1, totalrows: 1, totalIsApproximate: false }));
      }
      return Promise.resolve(respond({ status: "error" }, false));
    });
    render(<Notifications />);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeEnabled());
    expect(screen.getByText("Something happened to one")).toBeInTheDocument();
    expect(screen.queryByText("The notifications could not be loaded")).not.toBeInTheDocument();
  });

  it("keeps the badge fresh while the page stays open", async () => {
    servesNotifications([]);
    vi.useFakeTimers();
    try {
      // Counts the listings, without the requests for the unread count
      const listings = () => doFetch.mock.calls.map(call => String(call[0]))
        .filter(url => url.startsWith("/Notifications.paginate.json")
          && !url.includes("fieldName=read")).length;
      render(<Notifications />);
      await vi.waitFor(() => expect(listings()).toBe(1));

      servesNotifications([row("one", false)]);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(listings()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes the dropdown again", async () => {
    servesNotifications([]);
    render(<Notifications />);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    const entry = await screen.findByText("You have no notifications");

    fireEvent.keyDown(entry, { key: "Escape", code: "Escape" });

    await waitFor(() => {
      expect(screen.queryByText("You have no notifications")).not.toBeInTheDocument();
    });
  });
});
