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

import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";

import { appTheme } from "@iap/frontend-commons/appTheme";
import RowSplit from "@iap/frontend-commons/components/RowSplit";

const LABEL = "Resize the form and the document";

// A container 1000 pixels high, starting 100 pixels down the screen
function getContainer(): HTMLElement {
  const container = document.createElement("div");
  container.getBoundingClientRect = () => ({ top: 100, height: 1000 }) as DOMRect;
  return container;
}

function renderSplit(onAt = vi.fn(), at = 0.5) {
  const container = getContainer();
  render(
    <ThemeProvider theme={appTheme} defaultMode="light">
      <RowSplit at={at} onAt={onAt} container={() => container} label={LABEL} />
    </ThemeProvider>,
  );
  return screen.getByRole("separator", { name: LABEL });
}

beforeEach(() => {
  // Missing from jsdom
  Element.prototype.setPointerCapture = vi.fn();
});

describe("RowSplit", () => {
  it("shares the height where it is dragged to, keeping some for each part", () => {
    const onAt = vi.fn();
    const split = renderSplit(onAt);

    fireEvent.pointerMove(split, { clientY: 300, pointerId: 1 });
    fireEvent.pointerDown(split, { clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(split, { clientY: 400, pointerId: 1 });
    fireEvent.pointerMove(split, { clientY: 1100, pointerId: 1 });
    fireEvent.pointerUp(split, { pointerId: 1 });

    expect(onAt.mock.calls).toEqual([ [ 0.3 ], [ 0.8 ] ]);
    expect(document.body.style.cursor).toBe("");
  });

  it("moves by the arrow keys", () => {
    const onAt = vi.fn();
    const split = renderSplit(onAt);

    fireEvent.keyDown(split, { key: "ArrowDown" });
    fireEvent.keyDown(split, { key: "ArrowUp" });
    fireEvent.keyDown(split, { key: "Enter" });

    expect(onAt.mock.calls).toEqual([ [ 0.55 ], [ 0.45 ] ]);
  });

  it("shares the height evenly again on a double click", () => {
    const onAt = vi.fn();
    fireEvent.doubleClick(renderSplit(onAt, 0.7));

    expect(onAt).toHaveBeenCalledWith(0.5);
  });
});
