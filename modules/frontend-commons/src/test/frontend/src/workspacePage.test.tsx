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

import { render, screen } from "@testing-library/react";

import { useIsWorkspacePage, useWorkspacePage } from "@iap/frontend-commons/workspacePage";

function Shell() {
  return <p>{useIsWorkspacePage() ? "workspace" : "ordinary"}</p>;
}

function WorkspacePage() {
  useWorkspacePage();
  return null;
}

describe("workspacePage", () => {
  it("is an ordinary page until a workspace page is shown", () => {
    render(<Shell />);

    expect(screen.getByText("ordinary")).toBeInTheDocument();
  });

  it("makes the page a workspace for as long as any workspace page is shown", () => {
    const { rerender } = render(<><Shell /><WorkspacePage /><WorkspacePage /></>);
    expect(screen.getByText("workspace")).toBeInTheDocument();

    rerender(<><Shell /><WorkspacePage /></>);
    expect(screen.getByText("workspace")).toBeInTheDocument();

    rerender(<Shell />);
    expect(screen.getByText("ordinary")).toBeInTheDocument();
  });
});
