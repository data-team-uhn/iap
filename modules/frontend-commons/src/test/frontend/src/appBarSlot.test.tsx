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

import { Dialog, TextField } from "@mui/material";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

import {
  AppBarHeading,
  AppBarSlot,
  AppBarTools,
  STORE_KEY,
  useAppBarBack,
  useAppBarBackArrow,
  useAppBarCompact,
  useAppBarMenuNotice,
  useAppBarMenuNoticeText,
  useAppBarNavHidden,
  useIsAppBarBackShown,
  useIsAppBarCompact,
  useIsAppBarNavShown,
} from "@iap/frontend-commons/appBarSlot";
import { CollapsedActions } from "@iap/frontend-commons/components/ActionsMenu";
import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import { stubPhone, stubWideScreen } from "@iap/frontend-commons/phone.fixture";

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, STORE_KEY);
});

const Page = createContext("none");

// A heading that reads the page's context and keeps a count of its own
function Heading() {
  const page = use(Page);
  const [ clicks, setClicks ] = useState(0);
  return <button onClick={() => setClicks(clicks + 1)}>{`${page} heading, ${clicks} clicks`}</button>;
}

// A page that asks for a compact bar
function CompactPage() {
  useAppBarCompact();
  return null;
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

  it("keeps the heading's state as the slot comes", () => {
    const page = (slot: boolean) => (
      <>
        { slot && <header><AppBarSlot name="heading" /></header> }
        <main><AppBarHeading><Heading /></AppBarHeading></main>
      </>
    );
    const { rerender } = render(page(false));
    fireEvent.click(screen.getByRole("button", { name: "none heading, 0 clicks" }));

    rerender(page(true));

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "none heading, 1 clicks" }));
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
    stubWideScreen();
    render(page);

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });

  it("keeps the tools in place on a narrow screen", () => {
    stubPhone();
    render(page);

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });

  it("keeps the tools in place when the bar has no tools slot", () => {
    stubWideScreen();
    render(<main><AppBarTools><button>Save</button></AppBarTools></main>);

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });

  it("keeps tools of high priority in the bar on a narrow screen", () => {
    stubPhone();
    render(
      <>
        <header><AppBarSlot name="tools" /></header>
        <main><AppBarTools priority="high"><button>Save</button></AppBarTools></main>
      </>
    );

    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("button", { name: "Save" }));
  });

  it("makes the other tools the first lines of the bar's menu on a narrow screen", async () => {
    stubPhone();
    const publish = vi.fn();
    render(
      <>
        <header>
          <CollapsedActions label="More" icon={null}>
            <AppBarSlot name="menu" />
            <ActionIcon label="Dark mode" icon={null} onClick={vi.fn()} />
          </CollapsedActions>
        </header>
        <main><AppBarTools><ActionIcon label="Publish" icon={null} onClick={publish} /></AppBarTools></main>
      </>
    );

    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const lines = within(await screen.findByRole("menu")).getAllByRole("menuitem");
    expect(lines.map(line => line.textContent)).toEqual([ "Publish", "Dark mode" ]);
    fireEvent.click(lines[0]);
    expect(publish).toHaveBeenCalled();
  });

  it.each([ "Home", "End", "ArrowUp" ])("leaves %s to a field of a dialog that a line of the menu opened", key => {
    stubPhone();
    render(
      <>
        <header><CollapsedActions label="More" icon={null}><AppBarSlot name="menu" /></CollapsedActions></header>
        <AppBarTools>
          <ActionIcon label="Rename" icon={null} onClick={vi.fn()} />
          <Dialog open><TextField label="Name" /></Dialog>
        </AppBarTools>
      </>
    );

    // False when a handler took the key for itself
    expect(fireEvent.keyDown(screen.getByRole("textbox", { name: "Name" }), { key })).toBe(true);
  });
});

describe("AppBarTools, as the bar turns compact", () => {
  // A tool that counts its clicks
  function Counter() {
    const [ count, setCount ] = useState(0);
    return <button onClick={() => setCount(count + 1)}>{`Count ${count}`}</button>;
  }

  const page = (compact: boolean) => (
    <>
      <header><AppBarSlot name="tools" /></header>
      <main><AppBarTools><Counter /></AppBarTools></main>
      { compact && <CompactPage /> }
    </>
  );

  it("keeps a tool's state as it moves from the bar into the page", () => {
    stubWideScreen();
    const { rerender, unmount } = render(page(false));
    fireEvent.click(screen.getByRole("button", { name: "Count 0" }));

    rerender(page(true));

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Count 1" }));
    // Before afterEach drops the slots, which would leave the page's count below zero for the next test
    unmount();
  });

  it("keeps a tool's state as a later menu, such as the drawer's, stands in for the bar's", () => {
    stubPhone();
    const menus = (drawer: boolean) => (
      <>
        <header>
          <CollapsedActions label="More" icon={null}><AppBarSlot name="menu" /></CollapsedActions>
          { drawer && <CollapsedActions label="Drawer" icon={null}><AppBarSlot name="menu" /></CollapsedActions> }
        </header>
        <main><AppBarTools><Counter /></AppBarTools></main>
        <CompactPage />
      </>
    );
    // The menus stay mounted while closed, and show no button while they hold no lines
    const { rerender, unmount } = render(menus(false));
    fireEvent.click(screen.getByText("Count 0"));

    rerender(menus(true));
    const tool = screen.getByText("Count 1");
    expect(screen.getAllByRole("menu", { hidden: true }).at(-1)).toContainElement(tool);

    rerender(menus(false));
    expect(screen.getByText("Count 1")).toBe(tool);
    unmount();
  });
});

describe("useAppBarCompact", () => {
  function Mode() {
    return <span>{useIsAppBarCompact() ? "compact" : "full"}</span>;
  }

  it("makes the bar compact on a wide screen while the page that asks is shown", () => {
    stubWideScreen();
    const { rerender } = render(<><Mode /><CompactPage /></>);
    expect(screen.getByText("compact")).toBeInTheDocument();

    rerender(<Mode />);
    expect(screen.getByText("full")).toBeInTheDocument();
  });
});

describe("useAppBarNavHidden", () => {
  function Nav() {
    return <span>{useIsAppBarNavShown() ? "shown" : "hidden"}</span>;
  }

  function HidingPage() {
    useAppBarNavHidden();
    return null;
  }

  it("shows the navigation by default", () => {
    render(<Nav />);
    expect(screen.getByText("shown")).toBeInTheDocument();
  });

  it("hides the navigation while a page that hides it is shown, and shows it again after", () => {
    const { rerender } = render(<><Nav /><HidingPage /></>);
    expect(screen.getByText("hidden")).toBeInTheDocument();

    rerender(<Nav />);
    expect(screen.getByText("shown")).toBeInTheDocument();
  });

  it("keeps the navigation hidden until every page that hides it is gone", () => {
    const { rerender } = render(<><Nav /><HidingPage /><HidingPage /></>);
    rerender(<><Nav /><HidingPage /></>);
    expect(screen.getByText("hidden")).toBeInTheDocument();
  });
});

describe("useAppBarBack", () => {
  function Arrow() {
    return <span>{useAppBarBackArrow()?.label ?? "logo"}</span>;
  }

  function BackPage({ label }: { label: string }) {
    useAppBarBack({ label });
    return null;
  }

  it("asks for the back arrow of the page shown last, and for the logo once no page asks", () => {
    const { rerender } = render(<><Arrow /><BackPage label="Back to the list" /><BackPage label="Back up" /></>);
    expect(screen.getByText("Back up")).toBeInTheDocument();

    rerender(<><Arrow /><BackPage label="Back to the list" /></>);
    expect(screen.getByText("Back to the list")).toBeInTheDocument();

    rerender(<Arrow />);
    expect(screen.getByText("logo")).toBeInTheDocument();
  });

  it("is shown only while a page asks for the arrow and an entry of the bar draws it", () => {
    function Shown() {
      return <span>{useIsAppBarBackShown() ? "arrow shown" : "no arrow"}</span>;
    }
    const { rerender } = render(<><Shown /><BackPage label="Back up" /></>);
    expect(screen.getByText("no arrow")).toBeInTheDocument();

    rerender(<><Shown /><BackPage label="Back up" /><Arrow /></>);
    expect(screen.getByText("arrow shown")).toBeInTheDocument();

    rerender(<><Shown /><Arrow /></>);
    expect(screen.getByText("no arrow")).toBeInTheDocument();
  });
});

describe("useAppBarMenuNotice", () => {
  function Notice() {
    return <span>{useAppBarMenuNoticeText() ?? "nothing to notice"}</span>;
  }

  function Page({ notice }: { notice?: string }) {
    useAppBarMenuNotice(notice);
    return null;
  }

  it("gives the bar the page's notice while there is one", () => {
    const { rerender } = render(<><Notice /><Page /></>);
    expect(screen.getByText("nothing to notice")).toBeInTheDocument();

    rerender(<><Notice /><Page notice="unsaved changes" /></>);
    expect(screen.getByText("unsaved changes")).toBeInTheDocument();

    rerender(<Notice />);
    expect(screen.getByText("nothing to notice")).toBeInTheDocument();
  });
});
