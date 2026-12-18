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

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import StepPicker from "@iap/workflows/StepPicker";

import { drawnEntry, type } from "./vocabulary.fixture";

const USER_TASK = drawnEntry("UserTask", "userTask", [ "User Task" ], { label: "User Task" });
const RENAME = type("Rename", { label: "Rename Content", group: "Content", description: "Renames the item." });
const COPY = type("Copy", { label: "Copy Content", group: "Content" });

const renderPicker = () => {
  const onPick = vi.fn();
  render(<StepPicker label="Append after Review" types={[ USER_TASK, RENAME, COPY ]} onPick={onPick} onClose={vi.fn()} />);
  return onPick;
};

describe("StepPicker", () => {
  it("lists entries by label under their group, or their element type if they have none", async () => {
    renderPicker();
    await userEvent.click(screen.getByText("Content"));

    const content = screen.getByRole("treeitem", { name: "Content" });
    expect(within(content).getAllByRole("treeitem"))
      .toEqual([ "Copy Content", "Rename Content" ].map(name => screen.getByRole("treeitem", { name })));
    expect(screen.getByRole("treeitem", { name: "User Task" })).toHaveAttribute("aria-expanded", "false");
  });

  it("picks the entry found by what it does", async () => {
    const onPick = renderPicker();

    await userEvent.type(screen.getByRole("combobox", { name: "Append after Review" }), "renames{Enter}");

    expect(onPick).toHaveBeenCalledExactlyOnceWith(RENAME);
  });
});
