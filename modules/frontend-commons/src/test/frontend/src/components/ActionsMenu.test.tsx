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

import { type ReactNode } from "react";

import { Dialog, MenuItem, MenuList, TextField } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { inActionsMenu } from "@iap/frontend-commons/actionsMenu.fixture";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { ActionsMenu, CollapsedActions } from "@iap/frontend-commons/components/ActionsMenu";
import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import { stubPhone } from "@iap/frontend-commons/phone.fixture";

afterEach(() => vi.unstubAllGlobals());

const renderMenu = (children: ReactNode) => render(
  <ThemeProvider theme={appTheme}>
    <ActionsMenu label="Actions for “Consent”">{children}</ActionsMenu>
  </ThemeProvider>,
);

describe("ActionsMenu", () => {
  it("leaves the actions as buttons on a wider screen", () => {
    stubPhone(false);
    renderMenu(<ActionIcon label="Edit" icon={null} onClick={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for “Consent”" })).not.toBeInTheDocument();
  });

  it("does what a line asks given what held the menu, once the menu is closed", async () => {
    stubPhone(true);
    const edit = vi.fn();
    renderMenu(<ActionIcon label="Edit" icon={null} onClick={edit} />);
    const button = screen.getByRole("button", { name: "Actions for “Consent”" });

    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));

    expect(edit).toHaveBeenCalledWith(button.parentElement);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("shows no button with nothing to offer", async () => {
    stubPhone(true);
    renderMenu(null);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Actions for “Consent”" })).not.toBeInTheDocument();
    });
  });

  it("leaves its actions as they are inside another menu", () => {
    stubPhone(true);
    render(
      <ThemeProvider theme={appTheme}>
        {inActionsMenu(<ActionsMenu label="Actions for “Consent”"><button>Edit</button></ActionsMenu>)}
      </ThemeProvider>,
    );

    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for “Consent”" })).not.toBeInTheDocument();
  });

  // From the line named first, a key moves the focus to the line named last. The lines are Edit, Copy and Delete, and
  // Copy is in a list of its own.
  it.each([
    [ "Edit", "ArrowDown", "Copy" ],
    [ "Copy", "ArrowDown", "Delete" ],
    [ "Delete", "ArrowDown", "Edit" ],
    [ "Delete", "ArrowUp", "Copy" ],
    [ "Edit", "ArrowUp", "Delete" ],
    [ "Copy", "Home", "Edit" ],
    [ "Copy", "End", "Delete" ],
    [ "Copy", "x", "Copy" ],
  ])("moves the focus from %s on %s to %s", async (from, key, to) => {
    stubPhone(true);
    renderMenu(
      <>
        <ActionIcon label="Edit" icon={null} onClick={vi.fn()} />
        <MenuList role="group"><MenuItem>Copy</MenuItem></MenuList>
        <ActionIcon label="Delete" icon={null} onClick={vi.fn()} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions for “Consent”" }));
    const line = await screen.findByRole("menuitem", { name: from });
    act(() => line.focus());

    fireEvent.keyDown(line, { key });

    expect(screen.getByRole("menuitem", { name: to })).toHaveFocus();
  });

  it("starts from the last line on ArrowUp, while no line has the focus", async () => {
    stubPhone(true);
    renderMenu(<><MenuItem>Edit</MenuItem><MenuItem>Delete</MenuItem></>);
    fireEvent.click(screen.getByRole("button", { name: "Actions for “Consent”" }));

    fireEvent.keyDown(await screen.findByRole("menu"), { key: "ArrowUp" });

    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveFocus();
  });

  it.each([ "ArrowDown", "Home", "End" ])("leaves %s to a field of a dialog that an action opened", key => {
    stubPhone(true);
    renderMenu(<><MenuItem>Rename</MenuItem><Dialog open><TextField label="Name" /></Dialog></>);

    // False when a handler took the key for itself
    expect(fireEvent.keyDown(screen.getByRole("textbox", { name: "Name" }), { key })).toBe(true);
  });
});

describe("CollapsedActions", () => {
  it("makes the actions the lines of a menu on a wider screen too, behind the icon it is given", async () => {
    stubPhone(false);
    render(
      <CollapsedActions label="More" icon={<span>three lines</span>}>
        <ActionIcon label="Edit" icon={null} onClick={vi.fn()} />
      </CollapsedActions>,
    );
    const button = screen.getByRole("button", { name: "More" });
    expect(button).toHaveTextContent("three lines");

    fireEvent.click(button);

    expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeInTheDocument();
  });
});
