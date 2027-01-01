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

// Covers picking from a searched list under headings: opening and closing them, searching, and the keyboard.

import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChoiceTree from "@iap/frontend-commons/components/ChoiceTree";
import type { ChoiceTreeProps } from "@iap/frontend-commons/components/ChoiceTree";

const CHOICES = [
  { value: "addTag", label: "Add Tag", group: "Tags", description: "Labels the item." },
  { value: "removeTag", label: "Remove Tag", group: "Tags", icon: <svg /> },
  { value: "create", label: "Create", group: "Content", description: "Makes a new item." },
];

const renderTree = (props: Partial<ChoiceTreeProps> = {}) => {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(<ChoiceTree label="Append" choices={CHOICES} onPick={onPick} onClose={onClose} {...props} />);
  return { onPick, onClose, search: screen.getByRole("combobox", { name: "Append" }) };
};

const heading = (name: string) => screen.getByRole("treeitem", { name });
const choice = (name: string) => screen.queryByRole("treeitem", { name });
// The line the arrow keys are on
const activeLine = () =>
  document.getElementById(screen.getByRole("combobox").getAttribute("aria-activedescendant") ?? "");

describe("ChoiceTree", () => {
  it("lists closed groups in name order, each with its count", () => {
    renderTree();

    expect(screen.getAllByRole("treeitem").map(item => item.textContent)).toEqual([ "Content1", "Tags2" ]);
    expect(heading("Tags")).toHaveAttribute("aria-expanded", "false");
  });

  it("takes the focus when it appears", () => {
    expect(renderTree().search).toHaveFocus();
  });

  it("opens and closes a group from its heading, keeping the focus in the search", async () => {
    const { search } = renderTree();

    await userEvent.click(screen.getByText("Tags"));
    expect(within(heading("Tags")).getAllByRole("treeitem")).toHaveLength(2);
    expect(search).toHaveFocus();

    await userEvent.click(screen.getByText("Tags"));
    expect(choice("Add Tag")).not.toBeInTheDocument();
  });

  it("opens the current choice's group, and marks the choice", () => {
    renderTree({ current: "create" });

    expect(choice("Create")).toHaveAttribute("aria-selected", "true");
    expect(activeLine()).toBe(choice("Create"));
    expect(heading("Tags")).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the only group there is", () => {
    renderTree({ choices: CHOICES.slice(0, 2) });

    expect(choice("Add Tag")).toHaveAccessibleDescription("Labels the item.");
  });

  it("picks the choice clicked", async () => {
    const { onPick } = renderTree({ current: "addTag" });

    await userEvent.click(screen.getByText("Remove Tag"));

    expect(onPick).toHaveBeenCalledExactlyOnceWith("removeTag");
  });

  it.each([
    [ "a label", "REMOVE", [ "Remove Tag" ] ],
    [ "a description", "new", [ "Create" ] ],
    [ "a group and a label", "tags add", [ "Add Tag" ] ],
  ])("finds choices in closed groups by %s", async (_by, query, found) => {
    const { search } = renderTree();

    await userEvent.type(search, query);

    expect(screen.getAllByRole("group").flatMap(group => within(group).getAllByRole("treeitem")))
      .toEqual(found.map(choice));
  });

  it("closes the groups again once the search is erased", async () => {
    const { search } = renderTree();

    await userEvent.type(search, "tag");
    await userEvent.clear(search);

    expect(choice("Add Tag")).not.toBeInTheDocument();
  });

  it("keeps a heading open during a search", async () => {
    const { search } = renderTree();

    await userEvent.type(search, "tag");
    await userEvent.click(screen.getByText("Tags"));
    expect(choice("Add Tag")).toBeInTheDocument();

    await userEvent.clear(search);
    expect(choice("Add Tag")).not.toBeInTheDocument();
  });

  it("says when nothing matches, and Enter then picks nothing", async () => {
    const { search, onPick } = renderTree();

    await userEvent.type(search, "zebra{ArrowDown}{Enter}");

    expect(screen.getByRole("status")).toHaveTextContent("Nothing matches.");
    expect(onPick).not.toHaveBeenCalled();
  });

  it("picks the first match on Enter", async () => {
    const { search, onPick } = renderTree();

    await userEvent.type(search, "tag{Enter}");

    expect(onPick).toHaveBeenCalledExactlyOnceWith("addTag");
  });

  it("picks a match by label on Enter ahead of one by description or group", async () => {
    const addLink = { value: "addLink", label: "Add Link", group: "Links and tags" };
    const addTag = { value: "addTag", label: "Add Tag", group: "Links and tags" };
    const { search, onPick } = renderTree({ choices: [ addLink, addTag ] });

    await userEvent.type(search, "add tag{Enter}");

    expect(onPick).toHaveBeenCalledExactlyOnceWith("addTag");
  });

  it("opens a heading and picks under it from the keyboard", async () => {
    const { search, onPick } = renderTree();

    await userEvent.type(search, "{ArrowDown}{Enter}{ArrowDown}{Enter}");

    expect(onPick).toHaveBeenCalledExactlyOnceWith("create");
  });

  it("goes round the ends of the list with the arrow keys", async () => {
    const { search } = renderTree();

    await userEvent.type(search, "{ArrowUp}");
    expect(activeLine()).toBe(heading("Tags"));
    await userEvent.type(search, "{ArrowDown}");
    expect(activeLine()).toBe(heading("Content"));
    await userEvent.type(search, "{ArrowUp}");
    expect(activeLine()).toBe(heading("Tags"));
  });

  it("closes on Escape, without closing what is around it", async () => {
    const around = vi.fn();
    const onClose = vi.fn();
    render(
      <div role="presentation" onKeyDown={around}>
        <ChoiceTree label="Append" choices={CHOICES} onPick={vi.fn()} onClose={onClose} />
      </div>
    );

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledOnce();
    expect(around).not.toHaveBeenCalled();
  });

  it("leaves Enter to a character being composed", async () => {
    const { search, onPick } = renderTree();
    await userEvent.type(search, "tag");

    const enter = createEvent.keyDown(search, { key: "Enter", isComposing: true });
    fireEvent(search, enter);

    expect(onPick).not.toHaveBeenCalled();
  });

  describe("drawn as a field", () => {
    const FIELD = { label: "Type", icon: <svg data-testid="type-icon" /> };

    it("labels the search, with the icon at its start", () => {
      renderTree({ field: FIELD, placeholder: "Create" });

      expect(screen.getByLabelText("Type", { selector: "input" })).toHaveAttribute("placeholder", "Create");
      expect(screen.getByTestId("type-icon")).toBeInTheDocument();
    });

    it("hangs the list from the field, as wide as it", () => {
      const { search } = renderTree({ field: FIELD });

      const list = screen.getByRole("tree");
      expect(list.closest(".MuiPopper-root")).not.toBeNull();
      expect(search.closest(".MuiPopper-root")).toBeNull();
    });

    it("closes on its arrow, keeping the focus in the search until then", async () => {
      const { search, onClose } = renderTree({ field: FIELD });

      await userEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(onClose).toHaveBeenCalledOnce();
      expect(search).toHaveFocus();
    });

    it("keeps the focus in the search when the list is clicked", async () => {
      const { search, onPick } = renderTree({ field: FIELD });

      await userEvent.click(screen.getByText("Tags"));
      await userEvent.click(screen.getByText("Add Tag"));

      expect(onPick).toHaveBeenCalledExactlyOnceWith("addTag");
      expect(search).toHaveFocus();
    });
  });
});
