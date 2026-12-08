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

import type { ReactElement } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";

import { appTheme } from "@iap/frontend-commons/appTheme";
import Timeline from "@iap/submissions/review/Timeline";

vi.mock("@iap/submissions/review/people", () => ({ PersonName: ({ user }: { user: string }) => user }));

const at = "2026-11-02T10:00:00Z";

// The app's theme, which has the palette the reviewers' messages are tinted with
const themed = (element: ReactElement) => render(<ThemeProvider theme={appTheme} defaultMode="light">{element}</ThemeProvider>);

describe("Timeline", () => {
  it("says who each entry is for, and which wait for the next round", () => {
    themed(<Timeline entries={[
      { path: "/a", text: "The point as sent", author: "reb-reviewer", created: at, internal: false,
        side: "reviewers", mine: true, sentAt: at, round: 1, first: true },
      { path: "/b", text: "Our answer", author: "researcher", created: at, internal: false, side: "team",
        mine: false, sentAt: at, status: "answered" },
      { path: "/c", text: "Between us, check the key", author: "reb-reviewer-2", created: at, internal: true,
        side: "reviewers", mine: false },
      { path: "/d", text: "Who keeps the key?", author: "reb-reviewer", created: at, internal: false,
        side: "reviewers", mine: true, held: true },
    ]} onEdit={vi.fn()} onRemove={vi.fn()} />);

    expect(screen.getByText("Sent to the study team")).toBeInTheDocument();
    expect(screen.getByText("Study team")).toBeInTheDocument();
    expect(screen.getByText("Answered")).toBeInTheDocument();
    expect(screen.getByText("Reviewers only")).toBeInTheDocument();
    expect(screen.getByText(/goes with your next round/)).toBeInTheDocument();
    // Only the reader's own follow-up not sent yet can be changed: not the point as sent, nor a colleague's reply
    expect(screen.getAllByRole("button", { name: "Change it" })).toHaveLength(1);
  });
});
