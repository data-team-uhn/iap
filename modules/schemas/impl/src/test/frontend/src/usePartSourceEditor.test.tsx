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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

import { appTheme } from "@iap/frontend-commons/appTheme";
import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import type { SchemaSources, VersionSources } from "@iap/schemas/partSourcesModel";
import SchemaPage from "@iap/schemas/SchemaPage";

import { serveSchemas } from "./schemaServer.fixture";

// What a part of a version starts from, set from its card on the version's page

vi.mock("@iap/frontend-commons/actionsManager", () => ({ getActions: () => Promise.resolve([]) }));

const DRAFT = "/Schemas/study/v3";

const AGE = `${DRAFT}/intake/age`;

const TRIAL = { path: "/Schemas/trial", title: "Trial", version: "/Schemas/trial/v2",
  parts: [ { place: "form/age", name: "Age" }, { place: "form/years", name: "Years" } ] };

const PILOT = { path: "/Schemas/pilot", title: "Pilot", version: "/Schemas/pilot/v1",
  parts: [ { place: "form/age", name: "Pilot age" } ] };

const inTrial = (...links: SchemaSources["links"]): SchemaSources => ({ path: TRIAL.path, title: TRIAL.title, links });

const FROM_AGE = inTrial({ version: "2.0", active: true, carriesOver: true, place: "form/age", name: "Age" });

const startingFrom = (sources: SchemaSources[], originals = [ TRIAL ]): VersionSources => ({
  originals,
  parts: [ { path: AGE, sources,
    choices: Object.fromEntries(originals.map(({ path, parts }) => [ path, parts.map(part => part.place) ])) } ],
});

const renderVersion = (version: string) => render(
  <ThemeProvider theme={appTheme}>
    <MemoryRouter initialEntries={[ `/admin/schemas/study/${version}` ]}>
      <Routes><Route path="/admin/schemas/*" element={<SchemaPage />} /></Routes>
    </MemoryRouter>
  </ThemeProvider>,
  { wrapper: NoticeProvider },
);

// Shows the draft's page. `serveNext` changes what the server answers from then on.
const show = (served: VersionSources) => {
  const sources = { [DRAFT]: served };
  const posted = serveSchemas({ sources });
  renderVersion("v3");
  return { posted, serveNext: (next: VersionSources) => { sources[DRAFT] = next; } };
};

const card = async () => (await screen.findByText("Your age")).closest("li") as HTMLElement;

const openFrom = async (name: string) => {
  fireEvent.click(await within(await card()).findByRole("button", { name }));
  return screen.findByRole("dialog", { name: "What this question starts from" });
};

const pick = async (dialog: HTMLElement, field: string, option: string) => {
  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: field }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};

const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

const sent = (posted: { url: string; params: URLSearchParams }[]) =>
  posted.map(({ url, params }) => [ url, Object.fromEntries(params) ]);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("usePartSourceEditor", () => {
  it("sets what a part starts from, and shows it once the page is read again", async () => {
    const { posted, serveNext } = show(startingFrom([]));

    const dialog = await openFrom("What it starts from");
    await pick(dialog, "Trial", "Age (form/age)");
    serveNext(startingFrom([ FROM_AGE ]));
    save(dialog);

    expect(await within(await card()).findByText("Starts from “Age” in Trial")).toBeInTheDocument();
    expect(sent(posted)).toEqual([
      [ `${AGE}.startFrom.json`, { original: "/Schemas/trial", source: "/Schemas/trial/v2/form/age" } ],
    ]);
    // The line opens the dialog now, and the actions no longer do
    expect(within(await card()).queryByRole("button", { name: "What it starts from" })).not.toBeInTheDocument();
  });

  it("has nothing to save until something changes", async () => {
    show(startingFrom([]));

    const dialog = await openFrom("What it starts from");

    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("keeps the focus on the part's card when a change removes what opened the dialog", async () => {
    const { serveNext } = show(startingFrom([]));

    const setting = await openFrom("What it starts from");
    await pick(setting, "Trial", "Age (form/age)");
    serveNext(startingFrom([ FROM_AGE ]));
    save(setting);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await card()).toHaveFocus();

    const clearing = await openFrom("Change what it starts from");
    fireEvent.change(within(clearing).getByRole("combobox", { name: "Trial" }), { target: { value: "" } });
    serveNext(startingFrom([]));
    save(clearing);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await card()).toHaveFocus();
  });

  it("gives the focus back to what opened the dialog when nothing changes", async () => {
    show(startingFrom([ FROM_AGE ]));
    const line = await within(await card()).findByRole("button", { name: "Change what it starts from" });
    line.focus();

    const dialog = await openFrom("Change what it starts from");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(line).toHaveFocus());
  });

  it("names two schemas with the same title each on its own line", async () => {
    const alike = { ...FROM_AGE, path: "/Schemas/trial2" };
    show(startingFrom([ FROM_AGE, alike ]));

    expect(await screen.findAllByText("Starts from “Age” in Trial")).toHaveLength(2);
  });

  it("clears it from the line that says it", async () => {
    const { posted } = show(startingFrom([ FROM_AGE ]));

    const dialog = await openFrom("Change what it starts from");
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Trial" }), { target: { value: "" } });
    save(dialog);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent(posted)).toEqual([ [ `${AGE}.startFrom.json`, { original: "/Schemas/trial" } ] ]);
  });

  it("sends only the originals that changed", async () => {
    const { posted } = show(startingFrom([ FROM_AGE ], [ TRIAL, PILOT ]));

    const dialog = await openFrom("Change what it starts from");
    await pick(dialog, "Pilot", "Pilot age (form/age)");
    save(dialog);

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent(posted)).toEqual([
      [ `${AGE}.startFrom.json`, { original: "/Schemas/pilot", source: "/Schemas/pilot/v1/form/age" } ],
    ]);
  });

  it("says when nothing else in a schema can be picked", async () => {
    show({ originals: [], parts: [ { path: AGE, choices: {}, sources: [ FROM_AGE ] } ] });

    const dialog = await openFrom("Change what it starts from");

    expect(within(dialog).getByText(/nothing else can be picked/)).toBeInTheDocument();
  });

  it("only says what a part starts from where the server does not let it change", async () => {
    const name = `${DRAFT}/intake/name`;
    show({ originals: [ TRIAL ], parts: [ { path: name, choices: { [TRIAL.path]: [ "form/age" ] },
      sources: [ FROM_AGE ] } ] });

    expect(await screen.findByText("Starts from “Age” in Trial")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change what it starts from" })).not.toBeInTheDocument();
  });

  it("calls a part of a type the page does not know a part", async () => {
    const audit = "/Schemas/study/v2/audit";
    serveSchemas({
      sources: { "/Schemas/study/v2": { originals: [ TRIAL ], parts: [ { path: audit, sources: [],
        choices: { [TRIAL.path]: [ "form/age" ] } } ] } },
    });
    renderVersion("v2");

    const heading = await screen.findByText("Audit", { ignore: "script, style, button *" });
    fireEvent.click(await within(heading.closest("li") as HTMLElement)
      .findByRole("button", { name: "What it starts from" }));

    expect(await screen.findByRole("dialog", { name: "What this part starts from" })).toBeInTheDocument();
  });

  it("offers nothing on a version that no schema offers as a follow-up", async () => {
    show({ originals: [], parts: [] });

    expect(within(await card()).getByRole("button", { name: "When it applies" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "What it starts from" })).not.toBeInTheDocument();
  });

  it("still shows the outline when what parts start from cannot be read", async () => {
    serveSchemas({ failSources: true });
    renderVersion("v3");

    expect(await screen.findByText("What the parts start from could not be loaded")).toBeInTheDocument();
    expect(await card()).toBeInTheDocument();
  });
});
