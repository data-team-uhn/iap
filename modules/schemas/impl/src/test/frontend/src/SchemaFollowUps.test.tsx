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

import { useMemo, useState } from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import SchemaFollowUps from "@iap/schemas/SchemaFollowUps";

import { serveSchemas } from "./schemaServer.fixture";

const ALL_EVENTS = [ "offerFollowUp", "withdrawFollowUp" ];

const link = (label: string, name: string) =>
  ({ type: "/LinkTypes/followUp", label, reference: `/Schemas/${name}` });

// The schema that offers the follow-ups, open unless its tags say otherwise
const trial = (links: unknown[], events = ALL_EVENTS, tags: string[] = []) => ({
  "jcr:primaryType": "sch:Schema", "@path": "/Schemas/trial", "title": "Trial", tags, "@events": events,
  "link:links": links,
});

const show = ({ links = [], events, tags }: { links?: unknown[]; events?: string[]; tags?: string[] } = {}) => {
  const reload = vi.fn(() => Promise.resolve());
  const { container } = render(
    <MemoryRouter>
      <SchemaFollowUps reload={reload} schema={trial(links, events, tags)} />
    </MemoryRouter>,
    { wrapper: NoticeProvider },
  );
  return { reload, container };
};

// Shows a schema offering these kinds, each of which goes from the page once it is removed
const showRemovable = (...kinds: string[]) => {
  const posted = serveSchemas();
  const Page = () => {
    const [ offered, setOffered ] = useState(kinds);
    const schema = useMemo(() => trial(offered.map(kind => link(kind, "study"))), [ offered ]);
    const reload = () => {
      setOffered(kinds.filter(kind => posted.every(({ params }) => params.get("kind") !== kind)));
      return Promise.resolve();
    };
    return <SchemaFollowUps reload={reload} schema={schema} />;
  };
  render(<MemoryRouter><Page /></MemoryRouter>, { wrapper: NoticeProvider });
};

const remove = async (kind: string) => {
  fireEvent.click(await screen.findByRole("button", { name: `Remove ${kind}` }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: `Remove ${kind}` }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
};

const row = async (kind: string) => (await screen.findByText(kind)).closest("li") as HTMLElement;

const openDialog = async () => {
  const button = await screen.findByRole("button", { name: "Add follow-up" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  return screen.findByRole("dialog");
};

const typeName = (dialog: HTMLElement, name: string) =>
  fireEvent.change(within(dialog).getByRole("textbox", { name: /Name/ }), { target: { value: name } });

const pickSchema = async (dialog: HTMLElement, title: string) => {
  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: /Schema/ }));
  fireEvent.click(await screen.findByRole("option", { name: title }));
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SchemaFollowUps", () => {
  it("names each follow-up, and leads to the schema it is filed on", async () => {
    serveSchemas();
    show({ links: [ link("Renewal", "study"), link("Amendment", "study") ] });

    const amendment = await row("Amendment");
    expect(await within(amendment).findByRole("link", { name: "Clinical study" }))
      .toHaveAttribute("href", "/admin/schemas/study");
    expect(within(amendment).queryByText(/No follow-up can be started/)).not.toBeInTheDocument();
    expect(await row("Renewal")).toBeInTheDocument();
  });

  it("says when a follow-up cannot be started", async () => {
    serveSchemas();
    show({ links: [ link("Closure", "idea") ] });

    expect(await within(await row("Closure")).findByText(/until it has an active version/)).toBeInTheDocument();
  });

  it("removes one by its name, once confirmed", async () => {
    const posted = serveSchemas();
    const { reload } = show({ links: [ link("Amendment", "study") ] });

    fireEvent.click(within(await row("Amendment")).getByRole("button", { name: "Remove Amendment" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/already started are not affected/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove Amendment" }));

    expect(await screen.findByText("Amendment is removed")).toBeInTheDocument();
    expect(posted[0].url).toBe("/Schemas/trial.withdrawFollowUp.json");
    expect(posted[0].params.get("kind")).toBe("Amendment");
    expect(reload).toHaveBeenCalled();
  });

  it("moves the focus to the next one, then the last one, then to adding one, as they are removed", async () => {
    showRemovable("Amendment", "Closure", "Renewal");
    await waitFor(() => expect(screen.getByRole("button", { name: "Add follow-up" })).toBeEnabled());

    await remove("Amendment");
    expect(screen.getByRole("button", { name: "Remove Closure" })).toHaveFocus();
    await remove("Renewal");
    expect(screen.getByRole("button", { name: "Remove Closure" })).toHaveFocus();
    await remove("Closure");
    expect(screen.getByRole("button", { name: "Add follow-up" })).toHaveFocus();
  });

  it("lets the follow-ups of a retired schema change", async () => {
    serveSchemas();
    show({ links: [ link("Amendment", "study") ], tags: [ "retired" ] });

    expect(await screen.findByRole("button", { name: "Remove Amendment" })).toBeEnabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Add follow-up" })).toBeEnabled());
  });

  it("adds one, filed on another schema", async () => {
    const posted = serveSchemas();
    const { reload } = show();

    expect(await screen.findByText("This schema has no follow-ups.")).toBeInTheDocument();
    const dialog = await openDialog();
    const add = within(dialog).getByRole("button", { name: "Add" });
    typeName(dialog, " Amendment ");
    expect(add).toBeDisabled();
    await pickSchema(dialog, "Clinical study");
    fireEvent.click(add);

    expect(await screen.findByText("Amendment is added")).toBeInTheDocument();
    expect(posted[0].url).toBe("/Schemas/trial.offerFollowUp.json");
    expect(Object.fromEntries(posted[0].params)).toEqual({ kind: "Amendment", schema: "/Schemas/study" });
    expect(reload).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("warns before adding one that cannot be started yet", async () => {
    serveSchemas();
    show();

    const dialog = await openDialog();
    await pickSchema(dialog, "Idea");

    expect(within(dialog).getByText(/until it has an active version/)).toBeInTheDocument();
  });

  it("refuses a name already taken, whatever its case", async () => {
    serveSchemas();
    show({ links: [ link("Amendment", "study") ] });

    const dialog = await openDialog();
    typeName(dialog, "amendment");
    await pickSchema(dialog, "Clinical study");

    expect(within(dialog).getByText("This schema already has a follow-up called amendment.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("keeps the dialog open with the reason when the server refuses", async () => {
    serveSchemas({ answers: { "/Schemas/trial.offerFollowUp.json": {
      status: 400, error: "There is already one called Amendment" } } });
    const { reload } = show();

    const dialog = await openDialog();
    typeName(dialog, "Amendment");
    await pickSchema(dialog, "Clinical study");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));

    expect(await within(dialog).findByText("There is already one called Amendment")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("offers only what the server does", async () => {
    serveSchemas();
    show({ links: [ link("Amendment", "study") ], events: [] });

    expect(await row("Amendment")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows nothing when there are none and none can be added", () => {
    serveSchemas();
    const { container } = show({ events: [] });

    expect(container).toHaveTextContent("");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still lists them when the other schemas cannot be read", async () => {
    serveSchemas({ failReads: 500 });
    show({ links: [ link("Amendment", "study") ] });

    expect(await screen.findByText("The other schemas could not be loaded")).toBeInTheDocument();
    expect(within(await row("Amendment")).getByRole("link", { name: "study" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add follow-up" })).toBeDisabled();
  });
});
