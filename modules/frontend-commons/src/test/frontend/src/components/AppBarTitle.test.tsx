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

import AppBarTitle from "@iap/frontend-commons/components/AppBarTitle";

describe("AppBarTitle", () => {
  it("heads the page with the title alone", () => {
    const { container } = render(<AppBarTitle title="Version 1.0" />);

    expect(screen.getByRole("heading", { level: 1, name: "Version 1.0" })).toBeInTheDocument();
    expect(container.querySelectorAll(".MuiTypography-caption")).toHaveLength(0);
  });

  it("puts the overline, the status and the details on a line above the title", () => {
    render(
      <AppBarTitle title="Version 1.0" overline="Time off" status={<span>Draft</span>} details="The first try" />
    );

    const heading = screen.getByRole("heading", { name: "Version 1.0" });
    const line = screen.getByText("Time off").parentElement;
    expect(line).toContainElement(screen.getByText("Draft"));
    expect(line).toContainElement(screen.getByText("The first try"));
    expect(line?.nextElementSibling).toBe(heading);
  });
});
