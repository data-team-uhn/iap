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

import { createContext, use, useState } from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";

import { AppBarHeading, AppBarSlot, AppBarTools } from "@iap/frontend-commons/appBarSlot";

// A screen `md` wide or wider, or narrower, for AppBarTools
const stubScreen = (wide: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({
  matches: wide && query.includes("min-width"), media: query, onchange: null,
  addEventListener: () => undefined, removeEventListener: () => undefined,
  addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
}));

const Page = createContext("none");

// A heading that reads the page's context and keeps a count of its own
function Heading() {
  const page = use(Page);
  const [ clicks, setClicks ] = useState(0);
  return <button onClick={() => setClicks(clicks + 1)}>{`${page} heading, ${clicks} clicks`}</button>;
}

describe("AppBarHeading", () => {
  it("shows the heading in place when the bar has no heading slot", () => {
    render(<main><AppBarHeading><h1>Title</h1></AppBarHeading></main>);

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading", { name: "Title" }));
  });

  it("moves the heading into the slot, where it keeps the page's context and state", () => {
    render(
      <>
        <header><AppBarSlot name="heading" /></header>
        <Page value="Study">
          <main><AppBarHeading><Heading /></AppBarHeading></main>
        </Page>
      </>
    );

    fireEvent.click(screen.getByRole("button", { name: "Study heading, 0 clicks" }));

    const heading = screen.getByRole("button", { name: "Study heading, 1 clicks" });
    expect(screen.getByRole("banner")).toContainElement(heading);
    expect(screen.getByRole("main")).toBeEmptyDOMElement();
  });

  it("uses the slot registered last, and falls back on the earlier one when it goes", () => {
    const { rerender } = render(
      <>
        <header><AppBarSlot name="heading" /></header>
        <nav><AppBarSlot name="heading" /></nav>
        <AppBarHeading><h1>Title</h1></AppBarHeading>
      </>
    );
    expect(screen.getByRole("navigation")).toContainElement(screen.getByRole("heading"));

    rerender(
      <>
        <header><AppBarSlot name="heading" /></header>
        <AppBarHeading><h1>Title</h1></AppBarHeading>
      </>
    );
    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("heading"));
  });

  it("returns the heading to the page when the slot goes", () => {
    const { rerender } = render(
      <>
        <header><AppBarSlot name="heading" /></header>
        <main><AppBarHeading><h1>Title</h1></AppBarHeading></main>
      </>
    );

    act(() => rerender(<main><AppBarHeading><h1>Title</h1></AppBarHeading></main>));

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("heading"));
  });
});

describe("AppBarTools", () => {
  const page = (
    <>
      <header><AppBarSlot name="tools" /></header>
      <main><AppBarTools><button>Save</button></AppBarTools></main>
    </>
  );

  it("moves the tools into the slot on a wide screen", () => {
    stubScreen(true);
    render(page);

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });

  it("keeps the tools in place on a narrow screen", () => {
    stubScreen(false);
    render(page);

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });

  it("keeps the tools in place when the bar has no tools slot", () => {
    stubScreen(true);
    render(<main><AppBarTools><button>Save</button></AppBarTools></main>);

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });
});
