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
import userEvent from "@testing-library/user-event";

import ChoiceTreeField from "@iap/frontend-commons/components/ChoiceTreeField";

const CHOICES = [
  { value: "addTag", label: "Add Tag", group: "Tags", icon: <svg data-testid="tag-icon" /> },
  { value: "create", label: "Create", group: "Content" },
];

const renderField = (value = "addTag") => {
  const onPick = vi.fn();
  render(
    <>
      <ChoiceTreeField label="Type" choices={CHOICES} value={value} onPick={onPick} />
      <button type="button">Elsewhere</button>
    </>
  );
  return onPick;
};

const closedField = () => screen.getByRole("combobox", { name: "Type", expanded: false });
const search = () => screen.queryByRole("combobox", { name: "Type", expanded: true });

describe("ChoiceTreeField", () => {
  it("shows the choice held, with its icon", () => {
    renderField();

    expect(closedField()).toHaveValue("Add Tag");
    expect(screen.getByTestId("tag-icon")).toBeInTheDocument();
    expect(search()).not.toBeInTheDocument();
  });

  it("shows nothing for a value none of the choices holds", () => {
    renderField("gone");

    expect(closedField()).toHaveValue("");
  });

  it("opens on a click into a search over the choices, from the group of the one held", async () => {
    renderField();

    await userEvent.click(closedField());

    expect(search()).toHaveFocus();
    expect(search()).toHaveAttribute("placeholder", "Add Tag");
    expect(screen.getByRole("treeitem", { name: "Add Tag", selected: true })).toBeInTheDocument();
  });

  it.each([ "{Enter}", "{ArrowDown}", "{ArrowUp}", " " ])("opens on %s", async key => {
    renderField();
    closedField().focus();

    await userEvent.keyboard(key);

    expect(search()).toBeInTheDocument();
  });

  it("stays closed on any other key", async () => {
    renderField();
    closedField().focus();

    await userEvent.keyboard("a");

    expect(search()).not.toBeInTheDocument();
  });

  it("closes on the choice picked, and takes the focus back", async () => {
    const onPick = renderField();
    await userEvent.click(closedField());

    await userEvent.keyboard("create{Enter}");

    expect(onPick).toHaveBeenCalledExactlyOnceWith("create");
    expect(closedField()).toHaveFocus();
  });

  it("closes on Escape with nothing picked, and takes the focus back", async () => {
    const onPick = renderField();
    await userEvent.click(closedField());

    await userEvent.keyboard("{Escape}");

    expect(onPick).not.toHaveBeenCalled();
    expect(closedField()).toHaveFocus();
  });

  it("closes when left, leaving the focus where it went", async () => {
    renderField();
    await userEvent.click(closedField());

    await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));

    expect(search()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
  });
});
