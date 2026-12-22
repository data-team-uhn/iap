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

import {
  forgetNotifications, holdRequests, listRequests, markRequests, row, serveNothing, serveNotifications,
} from "./notifications.fixture";

const navigate = vi.fn();

vi.mock("react-router", async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  useNavigate: () => navigate,
}));

const openBell = () => fireEvent.click(screen.getByRole("button", { name: "Notifications" }));

// The badge stays in the page, hidden, and keeps its last number while it fades out
const badgeHidden = () => expect(document.querySelector(".MuiBadge-badge")).toHaveClass("MuiBadge-invisible");

describe("Notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forgetNotifications();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("shows how many notifications are unread", async () => {
    // The read one is sent as the string "true"
    serveNotifications([ row("one"), row("two", "true"), row("three") ]);

    render(<Notifications />);

    expect(await screen.findByText("2")).toBeInTheDocument();
  });

  it("shows the server's count, not what the page it fetched happens to hold", async () => {
    serveNotifications([ row("one", true), row("two", true) ], { unread: 120 });

    render(<Notifications />);

    expect(await screen.findByText("99+")).toBeInTheDocument();
  });

  it("lists the notifications as served, those not read yet marked, reading none by opening", async () => {
    const server = serveNotifications([ row("one"), row("two", true) ]);
    render(<Notifications />);

    openBell();

    expect(await screen.findByText("Something happened to one")).toBeInTheDocument();
    expect(screen.getByText("Something happened to two")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1);
    expect(screen.queryByText("You're all caught up")).not.toBeInTheDocument();
    expect(markRequests(server)).toHaveLength(0);
  });

  it("is a dialog named by its heading, with the first notification focused", async () => {
    serveNotifications([ row("one"), row("two") ]);
    render(<Notifications />);

    openBell();

    const first = (await screen.findByText("Something happened to one")).closest("[role=button]");
    expect(screen.getByRole("dialog", { name: "Notifications" })).toBeInTheDocument();
    await waitFor(() => expect(first).toHaveFocus());
  });

  it("says when all are read, still listing them", async () => {
    serveNotifications([ row("one", true) ]);
    render(<Notifications />);

    openBell();

    expect(await screen.findByText("Something happened to one")).toBeInTheDocument();
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });

  it("marks them all read from its header, the badge too", async () => {
    serveNotifications([ row("one"), row("two") ]);
    render(<Notifications />);
    expect(await screen.findByText("2")).toBeInTheDocument();
    openBell();

    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    expect(screen.queryAllByLabelText("Not read yet")).toHaveLength(0);
    badgeHidden();
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" }))
      .toHaveAttribute("aria-disabled", "true"));
    badgeHidden();
  });

  it("agrees with the What's new widget on what is read", async () => {
    serveNotifications([ row("one"), row("two") ]);
    render(<><Notifications /><WhatsNewWidget /></>);
    expect(await screen.findByText("2")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    badgeHidden();
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" }))
      .toHaveAttribute("aria-disabled", "true"));
    badgeHidden();
  });

  it("asks only for the caller's own notifications", async () => {
    const server = serveNotifications([ row("one") ]);

    render(<Notifications />);

    await waitFor(() => expect(listRequests(server)).toHaveLength(1));
    expect(listRequests(server)[0]).toContain("fieldName=recipient");
    expect(listRequests(server)[0]).toContain("fieldValue=%40me");
  });

  it("does not say there are no notifications before the list has loaded", async () => {
    const server = serveNotifications([]);
    holdRequests(server, url => url.startsWith("/Notifications.paginate.json"));
    render(<Notifications />);

    openBell();

    expect(await screen.findByRole("progressbar", { name: "Loading the notifications" })).toBeInTheDocument();
    expect(screen.queryByText("You have no notifications")).not.toBeInTheDocument();
  });

  it("says so when there are no notifications", async () => {
    serveNotifications([]);
    render(<Notifications />);

    openBell();

    expect(await screen.findByText("You have no notifications")).toBeInTheDocument();
  });

  it("follows a notification to what it is about, which reads it", async () => {
    const server = serveNotifications([ row("one") ]);
    render(<Notifications />);
    openBell();

    fireEvent.click(await screen.findByText("Something happened to one"));

    expect(navigate).toHaveBeenCalledWith("/Submissions/one");
    expect(markRequests(server)).toEqual([ "/Notifications/me/aa/bb/cc/one.markRead.json" ]);
    await waitFor(() => expect(screen.queryByText("Something happened to one")).not.toBeInTheDocument());
  });

  it("reads a notification about nothing when it is opened, leading nowhere", async () => {
    const server = serveNotifications([ row("one", false, 1, { subject: undefined }) ]);
    render(<Notifications />);
    openBell();

    fireEvent.click(await screen.findByText("Something happened to one"));

    expect(markRequests(server)).toEqual([ "/Notifications/me/aa/bb/cc/one.markRead.json" ]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("admits when the list cannot be loaded", async () => {
    serveNothing();
    render(<Notifications />);

    openBell();

    expect(await screen.findByText("The notifications could not be loaded")).toBeInTheDocument();
  });

  it("keeps showing the list when only the read markers fail, the unread ones unread again", async () => {
    serveNotifications([ row("one") ], { refuseMarks: true });
    render(<Notifications />);
    openBell();

    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" }))
      .toHaveAttribute("aria-disabled", "false"));
    expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1);
    expect(screen.queryByText("The notifications could not be loaded")).not.toBeInTheDocument();
  });

  it("keeps the badge fresh while the page stays open", async () => {
    const server = serveNotifications([]);
    vi.useFakeTimers();
    try {
      render(<Notifications />);
      await vi.waitFor(() => expect(listRequests(server)).toHaveLength(1));

      serveNotifications([ row("one") ]);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(screen.getByText("1")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes the list again", async () => {
    serveNotifications([]);
    render(<Notifications />);
    openBell();
    const entry = await screen.findByText("You have no notifications");

    fireEvent.keyDown(entry, { key: "Escape", code: "Escape" });

    await waitFor(() => expect(screen.queryByText("You have no notifications")).not.toBeInTheDocument());
  });
});
