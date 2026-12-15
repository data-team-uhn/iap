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

function row(name: string, read: boolean, extras: Record<string, unknown> = {}) {
  return { "@path": `/Notifications/me/${name}`, "@name": name, message: `The REB approved ${name}`, read,
    subject: `/Submissions/${name}`, "jcr:created": new Date().toISOString(), ...extras };
}

function respond(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, url: "", json: () => Promise.resolve(body) };
}

function serves(rows: Record<string, unknown>[]) {
  doFetch.mockImplementation((url: string) => {
    if (url.includes("fieldName=read")) {
      const total = rows.filter(one => one.read !== true).length;
      return Promise.resolve(respond({ rows: [], offset: 0, limit: 1, returnedrows: 0, totalrows: total,
        totalIsApproximate: false }));
    }
    if (url.startsWith("/Notifications.paginate.json")) {
      return Promise.resolve(respond({ rows, offset: 0, limit: 100, returnedrows: rows.length,
        totalrows: rows.length, totalIsApproximate: false }));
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

describe("WhatsNewWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The feed's poll uses the plain fetch, and answers from the same server
    vi.stubGlobal("fetch", doFetch);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("lists what happened, newest first, saying how long ago, those not read yet marked", async () => {
    serves([ row("study-a", false), row("study-b", true) ]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText("The REB approved study-a")).toBeInTheDocument();
    expect(screen.getAllByText("just now")).toHaveLength(2);
    expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1);
  });

  it("takes its title, subtitle and empty message from the extension", async () => {
    serves([]);

    render(<WhatsNewWidget extension={{ "ext:name": "What's new", "ext:subtitle": "What happened lately",
      "ext:emptyMessage": "Come back later" }} />);

    expect(await screen.findByText("Come back later")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What's new" })).toBeInTheDocument();
    expect(screen.getByText("What happened lately")).toBeInTheDocument();
  });

  it("lists them under the day they came on", async () => {
    serves([ row("study-a", false), row("study-b", true, { "jcr:created": "2020-01-15T12:00:00.000Z" }) ]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText("Jan 15, 2020")).toBeInTheDocument();
  });

  it("leads to what a notification is about, which reads it", async () => {
    serves([ row("study-a", false), row("study-b", false) ]);

    render(<WhatsNewWidget />);
    fireEvent.click(await screen.findByText("The REB approved study-a"));

    expect(navigate).toHaveBeenCalledWith("/Submissions/study-a");
    await waitFor(() => expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1));
    const marked = doFetch.mock.calls.map(([ url ]) => String(url)).filter(url => url.endsWith(".markRead.json"));
    expect(marked).toEqual([ "/Notifications/me/study-a.markRead.json" ]);
  });

  it("marks them all read when asked, at once on screen, the button busy until the server is done", async () => {
    serves([ row("study-a", false), row("study-b", false) ]);
    let release: () => void = () => undefined;
    const held = new Promise<void>(resolve => {
      release = resolve;
    });
    const serve = doFetch.getMockImplementation() as (url: string) => Promise<unknown>;
    doFetch.mockImplementation((url: string) => (url.endsWith(".markRead.json") ? held.then(() => serve(url))
      : serve(url)));

    render(<WhatsNewWidget />);
    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    expect(screen.queryAllByLabelText("Not read yet")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
    release();
    // Still in its place once they are all read, with nothing left to mark
    await waitFor(() => expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled());
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("lists every notification the feed holds, and marks every one read, not only the newest", async () => {
    serves(Array.from({ length: 12 }, (_, index) => row(`study-${String(index)}`, false)));

    render(<WhatsNewWidget />);
    expect(await screen.findAllByLabelText("Not read yet")).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));

    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(doFetch.mock.calls.filter(([ url ]) => String(url).endsWith(".markRead.json"))).toHaveLength(12);
  });

  it("says when there is nothing yet", async () => {
    serves([]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText(/Nothing new yet/)).toBeInTheDocument();
    // Under the bell the notifications come from
    expect(screen.getByTestId("NotificationsNoneOutlinedIcon")).toBeInTheDocument();
    // With nothing listed, there is nothing to mark
    expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument();
  });

  it("does not say there is nothing new before the list has loaded", () => {
    doFetch.mockReturnValue(new Promise(() => undefined));

    render(<WhatsNewWidget />);

    expect(screen.queryByText(/Nothing new yet/)).not.toBeInTheDocument();
  });

  it("says when the list could not be loaded, rather than that there is nothing new", async () => {
    doFetch.mockRejectedValue(new Error("offline"));

    render(<WhatsNewWidget />);

    expect(await screen.findByText("The notifications could not be loaded")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing new yet/)).not.toBeInTheDocument();
  });
});
