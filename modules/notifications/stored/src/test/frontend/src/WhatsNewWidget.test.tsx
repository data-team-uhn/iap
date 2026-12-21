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

import { formatDay } from "@iap/frontend-commons/dates";
import WhatsNewWidget from "@iap/stored-notifications/WhatsNewWidget";

import {
  NOW, forgetNotifications, holdRequests, markRequests, row, serveNothing, serveNotifications,
} from "./notifications.fixture";

const navigate = vi.fn();

vi.mock("react-router", async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  useNavigate: () => navigate,
}));

const markAllButton = () => screen.getByRole("button", { name: "Mark all as read" });

describe("WhatsNewWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forgetNotifications();
    // Only the clock, so that the requests still answer on their own
    vi.useFakeTimers({ toFake: [ "Date" ] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lists what happened, newest first, saying how long ago", async () => {
    serveNotifications([ row("study-a", false, 1), row("study-b", true, 3) ]);

    render(<WhatsNewWidget />);

    const messages = await screen.findAllByText(/^Something happened to/);
    expect(messages.map(message => message.textContent))
      .toEqual([ "Something happened to study-a", "Something happened to study-b" ]);
    expect(screen.getByText("1 hour ago")).toBeInTheDocument();
    expect(screen.getByText("3 hours ago")).toBeInTheDocument();
  });

  it("marks those not read yet", async () => {
    serveNotifications([ row("study-a"), row("study-b", true) ]);

    render(<WhatsNewWidget />);

    expect(await screen.findAllByLabelText("Not read yet")).toHaveLength(1);
  });

  it("takes its title, subtitle and empty message from the extension", async () => {
    serveNotifications([]);

    render(<WhatsNewWidget extension={{ "ext:name": "What's new", "ext:subtitle": "What happened lately",
      "ext:emptyMessage": "Come back later" }} />);

    expect(await screen.findByText("Come back later")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What's new" })).toBeInTheDocument();
    expect(screen.getByText("What happened lately")).toBeInTheDocument();
  });

  it("lists them under the day they came on", async () => {
    const longAgo = new Date(2020, 0, 15, 12, 0).getTime();
    serveNotifications([ row("study-a"), row("study-b", true, 1, { "jcr:created": new Date(longAgo).toISOString() }) ]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText("Today")).toBeInTheDocument();
    expect(screen.getByText(formatDay(longAgo, NOW))).toBeInTheDocument();
  });

  it("leads to what a notification is about, which reads it", async () => {
    const server = serveNotifications([ row("study-a"), row("study-b") ]);

    render(<WhatsNewWidget />);
    fireEvent.click(await screen.findByText("Something happened to study-a"));

    expect(navigate).toHaveBeenCalledWith("/Submissions/study-a");
    await waitFor(() => expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1));
    expect(markRequests(server)).toEqual([ "/Notifications/me/aa/bb/cc/study-a.markRead.json" ]);
  });

  it("marks them all read at once on screen, while the server is still marking them", async () => {
    const server = serveNotifications([ row("study-a"), row("study-b") ]);
    const release = holdRequests(server, url => url.endsWith(".markAllRead.json"));
    render(<WhatsNewWidget />);

    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    expect(screen.queryAllByLabelText("Not read yet")).toHaveLength(0);
    expect(screen.getByRole("progressbar", { name: "Marking them read" })).toBeInTheDocument();
    expect(markAllButton()).toHaveAttribute("aria-disabled", "true");
    release();
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  it("keeps the button, with nothing left to mark, and its focus", async () => {
    serveNotifications([ row("study-a") ]);
    render(<WhatsNewWidget />);
    const button = await screen.findByRole("button", { name: "Mark all as read" });
    button.focus();

    fireEvent.click(button);

    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(markAllButton()).toHaveAttribute("aria-disabled", "true");
    expect(markAllButton()).toHaveFocus();
  });

  it("marks them all read in one request", async () => {
    const server = serveNotifications(Array.from({ length: 12 }, (_, index) => row(`study-${String(index)}`)));
    render(<WhatsNewWidget />);
    expect(await screen.findAllByLabelText("Not read yet")).toHaveLength(12);

    fireEvent.click(markAllButton());

    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(markRequests(server)).toEqual([ "/Notifications.markAllRead.json" ]);
  });

  it("says when there is nothing yet, under the bell the notifications come from", async () => {
    serveNotifications([]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText("Nothing new yet.")).toBeInTheDocument();
    expect(screen.getByTestId("NotificationsNoneOutlinedIcon")).toBeInTheDocument();
  });

  it("has nothing to mark when there is nothing", async () => {
    serveNotifications([]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText("Nothing new yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument();
  });

  it("shows a spinner, not that there is nothing new, before the list has loaded", async () => {
    const server = serveNotifications([]);
    holdRequests(server, url => url.startsWith("/Notifications.paginate.json"));

    render(<WhatsNewWidget />);

    expect(await screen.findByRole("progressbar", { name: "Loading the notifications" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing new yet.")).not.toBeInTheDocument();
  });

  it("says when the list could not be loaded, and loads it again when asked", async () => {
    serveNothing();
    render(<WhatsNewWidget />);
    expect(await screen.findByText("The notifications could not be loaded")).toBeInTheDocument();
    expect(screen.queryByText("Nothing new yet.")).not.toBeInTheDocument();

    serveNotifications([ row("study-a") ]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Something happened to study-a")).toBeInTheDocument();
    expect(screen.queryByText("The notifications could not be loaded")).not.toBeInTheDocument();
  });
});
