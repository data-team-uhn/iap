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
    subject: `/Submissions/${name}`, "jcr:created": new Date(Date.now() - 2 * 3_600_000).toISOString(), ...extras };
}

function respond(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, url: "", json: () => Promise.resolve(body) };
}

// Answers both the feed's own requests and its background poll, which uses the global fetch
function serves(rows: Record<string, unknown>[]) {
  vi.stubGlobal("fetch", doFetch);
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
      return Promise.resolve(respond({ status: "ok" }));
    }
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
}

describe("WhatsNewWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists what happened, newest first, saying how long ago, those not read yet marked", async () => {
    serves([ row("study-a", false), row("study-b", true) ]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText("The REB approved study-a")).toBeInTheDocument();
    expect(screen.getAllByText("2 hours ago")).toHaveLength(2);
    expect(screen.getAllByLabelText("Not read yet")).toHaveLength(1);
  });

  it("leads to what a notification is about", async () => {
    serves([ row("study-a", false) ]);

    render(<WhatsNewWidget />);
    fireEvent.click(await screen.findByText("The REB approved study-a"));

    expect(navigate).toHaveBeenCalledWith("/Submissions/study-a");
  });

  it("marks them all read when asked, and offers it only while some are not read", async () => {
    serves([ row("study-a", false) ]);

    render(<WhatsNewWidget />);
    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));

    await waitFor(() => expect(doFetch.mock.calls.some(([ url ]) => String(url).endsWith(".markRead.json")))
      .toBe(true));
  });

  it("says when there is nothing yet", async () => {
    serves([]);

    render(<WhatsNewWidget />);

    expect(await screen.findByText(/Nothing new yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument();
  });

  it("says when the notifications cannot be read again to mark them read", async () => {
    serves([ row("study-a", false) ]);

    render(<WhatsNewWidget />);
    const mark = await screen.findByRole("button", { name: "Mark all as read" });
    doFetch.mockImplementation(() => Promise.resolve(respond({}, false)));
    fireEvent.click(mark);

    expect(await screen.findByText("The notifications could not be loaded")).toBeInTheDocument();
  });
});
