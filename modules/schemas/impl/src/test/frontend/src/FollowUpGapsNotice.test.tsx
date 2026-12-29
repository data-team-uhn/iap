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

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import FollowUpGapsNotice from "@iap/schemas/FollowUpGapsNotice";
import type { FollowUpGap } from "@iap/schemas/useFollowUpGaps";

import { serveSchemas } from "./schemaServer.fixture";

const STUDY = { path: "/Schemas/study/v2", title: "Clinical study", version: "2.0" };

const AMENDMENT = { path: "/Schemas/amendment/v1", title: "Amendment", version: "1.0" };

const RENEWAL = { path: "/Schemas/renewal/v1", title: "Renewal", version: "1.0" };

const LINK = { name: "Link matching parts" };

const ARMS = { path: `${AMENDMENT.path}/form/arms`, name: "\"How many arms?\"", linkable: true };

const SITES = { path: `${AMENDMENT.path}/form/sites`, name: "\"Which sites?\"", linkable: false };

const gap = (followUp: FollowUpGap["followUp"], ...parts: FollowUpGap["parts"]) =>
  ({ followUp, original: STUDY, parts });

// Shows the notice on the page of a version that offers the given events
const show = ({ path }: { path: string }, gaps: FollowUpGap[], events = [ "linkFollowUps" ]) => {
  const reload = vi.fn(() => Promise.resolve());
  render(
    <MemoryRouter>
      <FollowUpGapsNotice version={{ "@path": path, "version": "2.0", "@events": events }} gaps={gaps}
        reload={reload} />
    </MemoryRouter>,
    { wrapper: NoticeProvider },
  );
  return reload;
};

const lines = () => screen.getAllByRole("listitem").map(item => item.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FollowUpGapsNotice", () => {
  it("names what no longer carries over to a follow-up", () => {
    show(STUDY, [ gap(AMENDMENT, ARMS, SITES) ]);

    expect(screen.getByText("Some answers no longer carry over to “Amendment”"))
      .toBeInTheDocument();
    expect(lines()).toEqual([
      "\"How many arms?\" can be linked to a matching part of version 2.0",
      "\"Which sites?\" has no matching part in version 2.0",
    ]);
  });

  it("offers one action for all the follow-ups, which it links together", async () => {
    const posted = serveSchemas();
    const reload = show(STUDY, [ gap(AMENDMENT, ARMS), gap(RENEWAL, ARMS) ]);

    expect(within(screen.getByRole("note")).getAllByText(/no longer carry over/)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", LINK));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", LINK));

    expect(await screen.findByText("Follow-ups are linked to version 2.0")).toBeInTheDocument();
    expect(posted.map(({ url }) => url)).toEqual([ `${STUDY.path}.linkFollowUps.json` ]);
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("offers no linking when no part matches, or when the server does not offer it", () => {
    show(STUDY, [ gap(AMENDMENT, SITES) ]);
    show(STUDY, [ gap(AMENDMENT, ARMS) ], []);

    expect(screen.getAllByRole("note")).toHaveLength(2);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leads from the follow-up's own page to the version whose parts can be linked", () => {
    show(AMENDMENT, [ gap(AMENDMENT, ARMS) ]);

    expect(screen.getByText("Some answers no longer carry over from “Clinical study” 2.0"))
      .toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to version 2.0 of “Clinical study” to link them" }))
      .toHaveAttribute("href", "/admin/schemas/study/v2");
  });

  it("leads nowhere when no part can be linked", () => {
    show(AMENDMENT, [ gap(AMENDMENT, SITES) ]);

    expect(screen.getByRole("note")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows nothing when everything carries over", () => {
    show(STUDY, []);

    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
