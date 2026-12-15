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

import { MenuList } from "@mui/material";
import { act, fireEvent, render, screen } from "@testing-library/react";

import PersonaSwitcher from "@iap/homepage/PersonaSwitcher";
import { STORE_KEY, getActivePersona, setHeldPrincipals, useAvailablePersonas } from "@iap/ui-extension/personas";

// Only useAvailablePersonas is replaced, so that a test can offer a single persona. The rest is the
// real store.
vi.mock("@iap/ui-extension/personas", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@iap/ui-extension/personas")>();
  return { ...actual, useAvailablePersonas: vi.fn(actual.useAvailablePersonas) };
});

// The active persona is kept on `window`, which would carry it into the next test
afterEach(() => {
  Reflect.deleteProperty(window, STORE_KEY);
  window.sessionStorage.clear();
});

const renderInMenu = (onChoose?: () => void) =>
  render(<MenuList><PersonaSwitcher onChoose={onChoose} /></MenuList>);

describe("PersonaSwitcher", () => {
  // The check mark is decorative. aria-checked tells a screen reader which persona is active.
  it("lists the personas the user may act as, checking the active one", () => {
    renderInMenu();

    expect(screen.getByText("Acting as")).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "Submitter", checked: true })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "Reviewer", checked: false })).toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio", { name: "Navigator" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio", { name: "Administrator" })).not.toBeInTheDocument();
  });

  it("offers navigator and administrator once the user turns out to be one", () => {
    renderInMenu();

    act(() => setHeldPrincipals([ "iap-navigators", "iap-administrators" ]));

    expect(screen.getByRole("menuitemradio", { name: "Navigator", checked: false })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "Administrator", checked: false })).toBeInTheDocument();
  });

  it("puts on the chosen hat, and says so", () => {
    const onChoose = vi.fn();
    renderInMenu(onChoose);

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Reviewer" }));

    expect(getActivePersona()).toBe("reviewer");
    expect(onChoose).toHaveBeenCalledOnce();
    expect(screen.getByRole("menuitemradio", { name: "Reviewer", checked: true })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "Submitter", checked: false })).toBeInTheDocument();
  });

  it("renders nothing when there is only one persona to act as", () => {
    vi.mocked(useAvailablePersonas).mockReturnValueOnce([ "submitter" ]);

    renderInMenu();

    expect(screen.getByRole("menu")).toBeEmptyDOMElement();
  });
});
