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

import { WidgetHiddenContext } from "@iap/frontend-commons/components/Widget";
import { jsonResponse, stubFetch, type StubbedRequest } from "@iap/frontend-commons/fetch.fixture";
import IntroBannerWidget from "@iap/submissions/IntroBannerWidget";
import { announceSubmissionsChange } from "@iap/submissions/submissionsChange";

const LINE = "Get institutional authorization for a research study in one place.";
const EXTENSION = { "ext:text": LINE, "ext:readMoreURL": "/about" };

// A profile recording `values` for the banner's preference, as the profile API serves it
const profile = (name: string, values: string[]) => jsonResponse({ account: "jdoe", external: false, idp: "",
  principals: [], fields: [ { name, label: "Dashboard introduction", kind: "preference", dataType: "text",
    required: false, multiple: false, usable: true, readable: true, editable: true, provenance: "local", values } ] });

// The server the banner talks to: how many submissions the person started, what the profile holds, and how a save
// goes. Returns the stubbed fetch, whose calls hold every save.
function stubServer({ started = 1, hidden = false, preference = "dashboardIntro", saves = true, counts = true } = {}) {
  return stubFetch((request: StubbedRequest) => {
    if (request.url.startsWith("/Submissions.paginate.json")) {
      return counts
        ? jsonResponse({ rows: [], offset: 0, limit: 1, returnedrows: 0, totalrows: started,
          totalIsApproximate: false })
        : jsonResponse({}, 403);
    }
    if (request.method === "POST") {
      return jsonResponse({ status: saves ? "success" : "error", forbidden: false, changed: [], refused: {} });
    }
    return request.url.startsWith("/system/iap/profile") ? profile(preference, hidden ? [ "hidden" ] : []) : undefined;
  });
}

// Renders the banner in a dashboard cell, which records whether the banner hides it
function renderBanner(extension: Record<string, unknown> = EXTENSION) {
  const setHidden = vi.fn();
  render(<WidgetHiddenContext value={setHidden}><IntroBannerWidget extension={extension} /></WidgetHiddenContext>);
  return setHidden;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("IntroBannerWidget", () => {
  it("tells somebody who has started a submission what the application is for", async () => {
    stubServer();
    const setHidden = renderBanner();

    expect(await screen.findByText(LINE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read more" })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("button", { name: "Take the tour" })).toBeInTheDocument();
    expect(setHidden).toHaveBeenLastCalledWith(false);
  });

  it("offers no reading more without a page to read it on", async () => {
    stubServer();
    renderBanner({ "ext:text": LINE });

    expect(await screen.findByText(LINE)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Read more" })).not.toBeInTheDocument();
  });

  it.each([
    [ "who has started no submission", { started: 0 } ],
    [ "whose submissions cannot be counted", { counts: false } ],
    [ "who hid it before", { hidden: true } ],
  ])("hides itself and its place from somebody %s", async (_who, server) => {
    stubServer(server);
    const setHidden = renderBanner();

    await waitFor(() => expect(setHidden).toHaveBeenCalledWith(true));
    // Long enough for both readings to have come back
    await new Promise(resolve => { setTimeout(resolve, 20); });
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    expect(setHidden).not.toHaveBeenCalledWith(false);
  });

  it("goes once the last submission is deleted, and comes once the first is raised", async () => {
    stubServer();
    const setHidden = renderBanner();
    expect(await screen.findByText(LINE)).toBeInTheDocument();

    stubServer({ started: 0 });
    act(announceSubmissionsChange);
    await waitFor(() => expect(screen.queryByText(LINE)).not.toBeInTheDocument());
    expect(setHidden).toHaveBeenLastCalledWith(true);

    stubServer();
    act(announceSubmissionsChange);
    expect(await screen.findByText(LINE)).toBeInTheDocument();
  });

  it("starts the dashboard's guided tour", async () => {
    stubServer();
    const started = vi.fn();
    window.addEventListener("iap:tourstart", started);
    renderBanner();
    await userEvent.click(await screen.findByRole("button", { name: "Take the tour" }));
    expect((started.mock.calls[0][0] as CustomEvent).detail).toBe("dashboard");
    window.removeEventListener("iap:tourstart", started);
  });

  it("starts the tour the extension names", async () => {
    stubServer();
    const started = vi.fn();
    window.addEventListener("iap:tourstart", started);
    renderBanner({ ...EXTENSION, "ext:tour": "frontDoor" });
    await userEvent.click(await screen.findByRole("button", { name: "Take the tour" }));
    expect((started.mock.calls[0][0] as CustomEvent).detail).toBe("frontDoor");
    window.removeEventListener("iap:tourstart", started);
  });

  it("hides at once when closed, and records it in the profile preference the extension names", async () => {
    const fetchMock = stubServer({ preference: "frontDoorIntro" });
    const setHidden = renderBanner({ ...EXTENSION, "ext:preference": "frontDoorIntro" });

    await userEvent.click(await screen.findByRole("button", { name: "Hide this introduction" }));

    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    expect(setHidden).toHaveBeenLastCalledWith(true);
    expect(fetchMock).toHaveBeenCalledWith("/system/iap/profile",
      expect.objectContaining({ method: "POST", body: "frontDoorIntro=hidden" }));
  });

  it("stays hidden for the page when the profile does not take the change", async () => {
    stubServer({ saves: false });
    renderBanner();

    await userEvent.click(await screen.findByRole("button", { name: "Hide this introduction" }));

    await new Promise(resolve => { setTimeout(resolve, 20); });
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });
});
