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

import { AppBarTools } from "@iap/frontend-commons/appBarSlot";
import PageTools from "@iap/homepage/PageTools";

describe("PageTools", () => {
  it("shows the tools the page puts in the app bar on a wide screen", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("min-width"), media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    }));
    render(
      <>
        <header><PageTools /></header>
        <main><AppBarTools><button>Save</button></AppBarTools></main>
      </>
    );

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });
});
