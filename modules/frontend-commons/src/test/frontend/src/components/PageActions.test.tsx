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

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { inActionsMenu } from "@iap/frontend-commons/actionsMenu.fixture";
import { PageAction, PageActions } from "@iap/frontend-commons/components/PageActions";

describe("PageActions", () => {
  it("lays its actions out in one row", () => {
    render(<PageActions><PageAction label="Save" /><PageAction label="Close" /></PageActions>);

    const [ save, close ] = screen.getAllByRole("button");
    expect(save.parentElement).toBe(close.parentElement);
    expect(save.parentElement).toHaveStyle({ display: "flex", flexDirection: "row" });
  });

  it("is the lines of its menu, with nothing around them, inside a menu", () => {
    render(inActionsMenu(<PageActions><PageAction label="Save" /><PageAction label="Close" /></PageActions>));

    const [ save, close ] = screen.getAllByRole("menuitem");
    expect(save.parentElement).toBe(screen.getByRole("menu"));
    expect(close.parentElement).toBe(screen.getByRole("menu"));
  });
});

describe("PageAction", () => {
  it("is a button that runs its action, and may be disabled or under way", () => {
    const onClick = vi.fn();
    const { rerender } = render(<PageAction label="Save" icon={<span>+</span>} onClick={onClick} />);

    fireEvent.click(screen.getByRole("button", { name: /Save/ }));
    expect(onClick).toHaveBeenCalledOnce();

    rerender(<PageAction label="Save" disabled />);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    rerender(<PageAction label="Save" loading />);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("is a line of the menu it is in, which runs its action and closes the menu", () => {
    const onClick = vi.fn();
    const close = vi.fn();
    render(inActionsMenu(<PageAction label="Save" onClick={onClick} />, close));

    fireEvent.click(screen.getByRole("menuitem", { name: "Save" }));
    expect(close).toHaveBeenCalledOnce();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("is a link where it only goes somewhere, in a row and in a menu", () => {
    const { rerender } = render(<PageAction label="Open" to="/admin" />, { wrapper: MemoryRouter });
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/admin");

    rerender(inActionsMenu(<PageAction label="Open" to="/admin" />));
    expect(screen.getByRole("menuitem", { name: "Open" })).toHaveAttribute("href", "/admin");
  });

  it("marks a link to the current page, or to a page above it, in a row and in a menu", () => {
    const link = <PageAction label="Administration" to="/admin" />;
    const { rerender } = render(<MemoryRouter initialEntries={[ "/admin/workflows" ]}>{link}</MemoryRouter>);
    expect(screen.getByRole("link")).toHaveAttribute("aria-current", "page");

    rerender(<MemoryRouter>{inActionsMenu(link)}</MemoryRouter>);
    expect(screen.getByRole("menuitem")).toHaveAttribute("aria-current", "page");
  });

  it("is a disabled line while it is under way", () => {
    render(inActionsMenu(<PageAction label="Save" loading />));

    expect(screen.getByRole("menuitem", { name: "Save" })).toHaveAttribute("aria-disabled", "true");
  });
});
