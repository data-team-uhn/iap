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

import type { ReactElement } from "react";

import { MenuList } from "@mui/material";
import { act, fireEvent, render as renderBare, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { STORE_KEY as SLOTS_KEY, useAppBarBack } from "@iap/frontend-commons/appBarSlot";
import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import { jsonResponse, sessionInfo, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import { SESSION_INFO_URL } from "@iap/frontend-commons/reLogin";
import UserMenu, { STORE_KEY as USER_KEY } from "@iap/homepage/UserMenu";
import { STORE_KEY, getActivePersona, setActivePersona } from "@iap/ui-extension/personas";

// The menu's identity entry is a router link, so every render needs a router around it. Wrapping
// here rather than in each test keeps the tests about the menu instead of about its context.
const render = (ui: ReactElement) => renderBare(<MemoryRouter>{ui}</MemoryRouter>);

// Answers the two Sling endpoints the menu reads: the session info, with the username, and the
// user's properties, with the full name
const stubUserEndpoints = (userId: string, userProperties: Record<string, unknown> = {}) =>
  stubFetch(sessionInfo(userId), () => jsonResponse(userProperties));

// Lets the menu finish with what the session reported, which reaches it through a chain of promises
const sessionRead = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 0); }));

afterEach(() => {
  vi.unstubAllGlobals();
  // The active persona is kept on `window`, which would carry it into the next test
  Reflect.deleteProperty(window, STORE_KEY);
  window.sessionStorage.clear();
  Reflect.deleteProperty(window, SLOTS_KEY);
  Reflect.deleteProperty(window, USER_KEY);
});

describe("UserMenu", () => {
  it("shows an avatar with the user's initials, from their full name", async () => {
    stubUserEndpoints("jdoe", { displayName: "Jane Doe" });

    render(<UserMenu />);

    expect(await screen.findByText("JD", {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it("falls back to the user name for the initials when there is no full name", async () => {
    stubUserEndpoints("admin");

    render(<UserMenu />);

    expect(await screen.findByText("A")).toBeInTheDocument();
  });

  it("identifies the account and offers a working sign out in its menu", async () => {
    stubUserEndpoints("jdoe", { displayName: "Jane Doe" });

    render(<UserMenu />);

    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));

    expect(await screen.findByText("jdoe")).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    const signOut = screen.getByText("Sign out").closest("a");
    expect(signOut).toHaveAttribute("href", "/system/sling/logout");
  });

  it("renders nothing while the user is unknown", () => {
    // A fetch that never ends
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

    const { container } = render(<UserMenu />);

    expect(container).toBeEmptyDOMElement();
  });

  it("closes its menu again", async () => {
    stubUserEndpoints("jdoe", { displayName: "Jane Doe" });
    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));
    const entry = await screen.findByText("Sign out");

    fireEvent.keyDown(entry, { key: "Escape", code: "Escape" });

    await waitFor(() => { expect(screen.queryByText("Sign out")).not.toBeInTheDocument(); });
  });

  it("renders nothing when the session reports no user at all", async () => {
    stubFetch({ [SESSION_INFO_URL]: jsonResponse({}) });

    const { container } = render(<UserMenu />);
    await sessionRead();

    expect(container).toBeEmptyDOMElement();
  });

  it("shows no initials for a user whose name is all whitespace", async () => {
    stubUserEndpoints("   ", { displayName: "   " });

    render(<UserMenu />);

    expect((await screen.findByRole("button", { name: "Account:" })).textContent).toBe("");
  });

  it("reports a failure to identify the user, and renders nothing", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => { /* keep the output quiet */ });
    stubFetch({ [SESSION_INFO_URL]: new Response(null, { status: 403 }) });

    const { container } = render(<UserMenu />);

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Something went wrong identifying the current user", expect.any(Error));
    });
    expect(container).toBeEmptyDOMElement();
    errorSpy.mockRestore();
  });

  it("falls back to the user name when the profile cannot be read", async () => {
    stubFetch(sessionInfo("jdoe"), () => new Response(null, { status: 500 }));

    render(<UserMenu />);

    // The initials come from the username, and the menu shows no full name
    expect(await screen.findByText("J")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Account: jdoe" }));
    expect(await screen.findByText("jdoe")).toBeInTheDocument();
  });

  it("takes two initials from a user name of several words", async () => {
    stubFetch(sessionInfo("demo-researcher"));

    render(<UserMenu />);

    expect(await screen.findByText("DR")).toBeInTheDocument();
  });

  it("falls back to the user name when the profile request fails", async () => {
    stubFetch(sessionInfo("jdoe"));

    render(<UserMenu />);

    expect(await screen.findByText("J")).toBeInTheDocument();
  });

  it("shows the avatar at once when mounted again, without asking Sling again", async () => {
    const fetchMock = stubUserEndpoints("jdoe", { displayName: "Jane Doe" });
    const { unmount } = render(<UserMenu />);
    await screen.findByText("JD");
    unmount();
    fetchMock.mockClear();

    render(<UserMenu />);

    expect(screen.getByText("JD")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks Sling again when mounted after the session reported no user", async () => {
    const fetchMock = stubFetch({ [SESSION_INFO_URL]: jsonResponse({}) });
    const { unmount } = render(<UserMenu />);
    await sessionRead();
    unmount();

    render(<UserMenu />);
    await sessionRead();

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("offers the personas to act as, and closes once one is chosen", async () => {
    stubUserEndpoints("jdoe", {});
    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));

    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Reviewer" }));

    expect(getActivePersona()).toBe("reviewer");
    await waitFor(() => { expect(screen.queryByText("Sign out")).not.toBeInTheDocument(); });
  });

  // A profile as the profile API serves it: the principals held, and the persona to start in
  const profile = (principals: string[], persona = "") => jsonResponse({ account: "jdoe", external: false, idp: "",
    principals, fields: [ { name: "persona", label: "Default persona", kind: "preference", dataType: "text",
      required: false, multiple: false, usable: true, readable: true, editable: true, provenance: "local",
      values: persona ? [ persona ] : [] } ] });
  const stubWithProfile = (answer: Response) => stubFetch(sessionInfo("jdoe"),
    request => (request.url.startsWith("/system/iap/profile") ? answer : jsonResponse({})));

  it("offers the navigator persona to a navigator, from the principals of their profile", async () => {
    stubWithProfile(profile([ "everyone", "iap-navigators" ]));

    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));

    expect(await screen.findByRole("menuitemradio", { name: "Navigator" })).toBeInTheDocument();
  });

  it("offers no navigator persona to anybody else", async () => {
    stubWithProfile(profile([ "everyone" ]));

    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));

    expect(await screen.findByRole("menuitemradio", { name: "Reviewer" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio", { name: "Navigator" })).not.toBeInTheDocument();
  });

  it("starts in the persona the profile prefers, unless one was chosen on the page already", async () => {
    stubWithProfile(profile([ "iap-navigators" ], "navigator"));
    const { unmount } = render(<UserMenu />);
    await screen.findByRole("button", { name: "Account: jdoe" });
    await waitFor(() => expect(getActivePersona()).toBe("navigator"));
    unmount();

    Reflect.deleteProperty(window, USER_KEY);
    setActivePersona("reviewer");
    render(<UserMenu />);
    await screen.findByRole("button", { name: "Account: jdoe" });
    await sessionRead();
    expect(getActivePersona()).toBe("reviewer");
  });

  it("keeps the persona chosen before the page was reloaded, over the one the profile prefers", async () => {
    stubWithProfile(profile([ "iap-navigators" ], "navigator"));
    setActivePersona("reviewer");
    Reflect.deleteProperty(window, STORE_KEY);

    render(<UserMenu />);
    await screen.findByRole("button", { name: "Account: jdoe" });
    await sessionRead();

    expect(getActivePersona()).toBe("reviewer");
  });

  it("forgets the persona chosen on signing out", async () => {
    stubWithProfile(profile([]));
    setActivePersona("reviewer");
    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));
    const signOut = await screen.findByRole("menuitem", { name: "Sign out" });
    // jsdom cannot leave the page
    signOut.addEventListener("click", event => event.preventDefault());

    fireEvent.click(signOut);

    expect(window.sessionStorage.getItem(STORE_KEY)).toBeNull();
  });

  it("offers the personas that need no principal when the profile cannot be read", async () => {
    stubWithProfile(jsonResponse({ error: "Not found" }, 404));

    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));

    expect(await screen.findByRole("menuitemradio", { name: "Submitter", checked: true })).toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio", { name: "Navigator" })).not.toBeInTheDocument();
  });

  it("offers the identity itself as the way into the profile", async () => {
    stubUserEndpoints("jdoe", { displayName: "Jane Doe" });

    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));

    // The name is what a person looks for when they want their own settings, so the name is what
    // has to be clickable -- asserted through the link that wraps it rather than by its position
    const identity = (await screen.findByText("jdoe")).closest("a");
    expect(identity).toHaveAttribute("href", "/profile");
    expect(identity).toHaveTextContent("Profile and settings");
  });

  it("closes the menu on the way to the profile", async () => {
    stubUserEndpoints("jdoe", { displayName: "Jane Doe" });

    render(<UserMenu />);
    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));
    fireEvent.click(screen.getByText("Profile and settings"));

    await waitFor(() => { expect(screen.queryByText("Sign out")).not.toBeInTheDocument(); });
  });

  it("gives its lines, without the avatar, to the compact app bar's menu, and closes it once a persona is chosen",
    async () => {
      stubUserEndpoints("jdoe", { displayName: "Jane Doe" });
      const close = vi.fn();
      render(
        <ActionsMenuContext value={{ close, trigger: document.body }}>
          <MenuList><UserMenu /></MenuList>
        </ActionsMenuContext>
      );

      expect(await screen.findByText("Jane Doe")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Account: jdoe" })).not.toBeInTheDocument();
      expect(screen.getByText("Sign out").closest("a")).toHaveAttribute("href", "/system/sling/logout");
      fireEvent.click(screen.getByRole("menuitemradio", { name: "Reviewer" }));
      expect(close).toHaveBeenCalled();
    });

  it("leads to the landing page while a back arrow takes the logo's place", async () => {
    stubUserEndpoints("jdoe", {});
    function BackPage() {
      useAppBarBack();
      return null;
    }
    render(<><UserMenu /><BackPage /></>);

    fireEvent.click(await screen.findByRole("button", { name: "Account: jdoe" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Home" }));

    await waitFor(() => { expect(screen.queryByText("Sign out")).not.toBeInTheDocument(); });
  });
});
