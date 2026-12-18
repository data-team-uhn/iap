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

import { EDIT_HINT, withEditHints } from "@iap/frontend-commons/entityGrid/editHints";
import type { EntityRow } from "@iap/frontend-commons/entityGrid/pagination";
import type { EntityGridColumn } from "@iap/frontend-commons/entityGrid/registry";

import type { GridRenderCellParams } from "@mui/x-data-grid-pro";

const params = { formattedValue: "A description" } as GridRenderCellParams<EntityRow>;

// The column's `any` generics make the grid's own cell params type look unsafe to the rule
// eslint-disable-next-line @typescript-eslint/no-unsafe-argument
const cellOf = (column: EntityGridColumn) => render(<>{column.renderCell?.(params)}</>);

describe("withEditHints", () => {
  it("leaves a column that cannot be edited as it is", () => {
    const column = { field: "title" };

    expect(withEditHints([ column ])).toEqual([ column ]);
  });

  it("puts a pencil beside the value of an editable column", () => {
    const [ column ] = withEditHints([ { field: "description", editable: true } ]);

    const { container } = cellOf(column);

    expect(screen.getByText("A description")).toBeInTheDocument();
    expect(container.querySelector(`.${EDIT_HINT} svg`)).not.toBeNull();
  });

  it("puts it beside what the column renders itself", () => {
    const [ column ] = withEditHints([ { field: "description", editable: true, renderCell: () => <b>Rendered</b> } ]);

    const { container } = cellOf(column);

    expect(screen.getByText("Rendered")).toBeInTheDocument();
    expect(container.querySelector(`.${EDIT_HINT}`)).not.toBeNull();
  });
});
