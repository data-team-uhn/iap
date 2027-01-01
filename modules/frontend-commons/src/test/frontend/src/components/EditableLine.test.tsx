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

import ScienceIcon from "@mui/icons-material/Science";
import { fireEvent, render, screen } from "@testing-library/react";

import EditableLine from "@iap/frontend-commons/components/EditableLine";

const show = (onEdit?: () => void) => render(
  <EditableLine Icon={ScienceIcon} accent="text.secondary" surface="action.hover" editLabel="Change it"
    onEdit={onEdit}>
    Measured twice
  </EditableLine>,
);

describe("EditableLine", () => {
  it("only says something where it cannot be changed", () => {
    show();

    expect(screen.getByText("Measured twice")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("is a button that says what it changes, where it can be", () => {
    const onEdit = vi.fn();
    show(onEdit);

    const line = screen.getByRole("button", { name: "Change it" });
    expect(line).toHaveAccessibleDescription("Measured twice");
    fireEvent.click(line);
    expect(onEdit).toHaveBeenCalled();
  });
});
