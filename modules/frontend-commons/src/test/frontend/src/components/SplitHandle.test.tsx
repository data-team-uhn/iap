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
import SplitHandle from "@iap/frontend-commons/components/SplitHandle";

const LABEL = "Resize the panel";

// A container 1000 pixels wide, so the panel can grow to 700 beside a page kept at 300
function getContainer(): HTMLElement {
  const container = document.createElement("div");
  container.getBoundingClientRect = () => ({ width: 1000 }) as DOMRect;
  return container;
}

function renderHandle(onWidth = vi.fn(), onReset?: () => void) {
  const container = getContainer();
  render(
    <ThemeProvider theme={appTheme} defaultMode="light">
      <SplitHandle
        width={400}
        onWidth={onWidth}
        container={() => container}
        min={200}
        reserve={300}
        label={LABEL}
        onReset={onReset}
      />
    </ThemeProvider>,
  );
  return screen.getByRole("separator", { name: LABEL });
}

beforeEach(() => {
  // Missing from jsdom
  Element.prototype.setPointerCapture = vi.fn();
});

describe("SplitHandle", () => {
  it("widens the part on its right as it is dragged left, up to what leaves the other its share", () => {
    const onWidth = vi.fn();
    const handle = renderHandle(onWidth);

    fireEvent.pointerDown(handle, { clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 450, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 100, pointerId: 1 });

    expect(onWidth.mock.calls).toEqual([ [ 450 ], [ 700 ] ]);
    expect(document.body.style.cursor).toBe("");
  });

  it("moves by the arrow keys, never under its least width", () => {
    const onWidth = vi.fn();
    const handle = renderHandle(onWidth);

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    fireEvent.keyDown(handle, { key: "Enter" });

    expect(onWidth.mock.calls).toEqual([ [ 416 ], [ 384 ] ]);
  });

  it("is put back by a double click, when it is told how", () => {
    const onReset = vi.fn();
    fireEvent.doubleClick(renderHandle(vi.fn(), onReset));

    expect(onReset).toHaveBeenCalledOnce();
  });
});
