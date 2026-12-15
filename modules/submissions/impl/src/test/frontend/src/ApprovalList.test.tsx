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

import { act, render, screen } from "@testing-library/react";

import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import type ApprovalListComponent from "@iap/submissions/ApprovalList";

const DEFINITIONS = [
  { name: "reb-approved", label: "REB approved" },
  { name: "digital-approved", label: "Digital approved" },
  { name: "privacy-reviewed", label: "Privacy reviewed" },
  { name: "unlabeled" },
];

let ApprovalList: typeof ApprovalListComponent;

describe("ApprovalList", () => {
  // Tag definitions are cached until the page reloads, so each test imports the modules again
  beforeEach(async () => {
    vi.resetModules();
    ({ default: ApprovalList } = await import("@iap/submissions/ApprovalList"));
    stubFetch(() => jsonResponse({ tags: DEFINITIONS }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it("ticks who approved, in the definitions' order, with the full labels under the pointer", async () => {
    render(<ApprovalList tags={[ "digital-approved", "in-review", "reb-approved" ]} />);

    expect(await screen.findByText("REB ✓ · Digital ✓")).toHaveAttribute("title", "REB approved, Digital approved");
  });

  it("keeps the words of an outcome that is not an approval, and the name of one without a label", async () => {
    render(<ApprovalList tags={[ "privacy-reviewed", "unlabeled" ]} />);

    expect(await screen.findByText("Privacy reviewed · unlabeled")).toBeInTheDocument();
  });

  it("shows what it is given for none", async () => {
    render(<ApprovalList tags={[ "in-review" ]} none="—" />);

    expect(await screen.findByText("—")).toBeInTheDocument();
  });

  it("shows nothing for none when given nothing for it", async () => {
    const { container } = render(<ApprovalList />);

    // Once the definitions have arrived, so that it is not just still loading
    await act(() => Promise.resolve());
    expect(container).toBeEmptyDOMElement();
  });
});
