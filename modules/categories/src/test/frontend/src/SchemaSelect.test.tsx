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

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import SchemaSelect from "@iap/categories/SchemaSelect";
import { jsonResponse, stubFailingFetch, stubFetch } from "@iap/frontend-commons/fetch.fixture";

// The JSON of /Schemas as the server lists it: retired schemas left out, and each schema holding its
// active version only. Here a titled schema, one whose title and version label fall back to node
// names, and one with no active version. The picker skips the rest: nodes that are not schemas or
// versions, and the schema with no version.
const schemasJson = {
  "jcr:primaryType": "sch:SchemasHomepage",
  "notASchema": { "jcr:primaryType": "nt:unstructured" },
  "basic": {
    "jcr:primaryType": "sch:Schema",
    "@name": "basic",
    "@path": "/Schemas/basic",
    "title": "Basic study",
    "notAVersion": { "jcr:primaryType": "nt:unstructured" },
    "v2": {
      "jcr:primaryType": "sch:SchemaVersion", "@name": "v2", "@path": "/Schemas/basic/v2", "version": "2.0",
      "tags": ["active"],
    },
  },
  "untitled": {
    "jcr:primaryType": "sch:Schema",
    "@name": "untitled",
    "@path": "/Schemas/untitled",
    "v1": { "jcr:primaryType": "sch:SchemaVersion", "@name": "v1", "@path": "/Schemas/untitled/v1" },
  },
  "drafted": { "jcr:primaryType": "sch:Schema", "@name": "drafted", "@path": "/Schemas/drafted" },
};

const stubSchemas = () => stubFetch(() => jsonResponse(schemasJson));

const renderSelect = (value = "") => {
  const onChange = vi.fn();
  render(<SchemaSelect value={value} onChange={onChange} />);
  return { onChange };
};

// The options only exist once the Select's menu is open
const openMenu = async () => {
  await waitFor(() => { expect(screen.getByRole("combobox")).toBeEnabled(); });
  fireEvent.mouseDown(screen.getByRole("combobox"));
  return screen.findByRole("listbox");
};

describe("SchemaSelect", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("waits for the schemas before letting anything be picked", () => {
    stubSchemas();

    renderSelect();

    expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
  });

  it("asks for the schemas without inlining the workflows their versions reference", async () => {
    stubSchemas();

    renderSelect();

    // The URL alone, since useAuthenticatedFetch passes an init argument of its own
    await waitFor(() => {
      expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/Schemas.deep.simple.json");
    });
  });

  it("names each schema's active version", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    const schema = within(listbox).getByText("Basic study").closest("li") as HTMLElement;
    expect(within(schema).getByText("Version 2.0 is active")).toBeInTheDocument();
  });

  it("falls back to the node name for a schema with no title, and for a version with no label", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    const schema = within(listbox).getByText("untitled").closest("li") as HTMLElement;
    expect(within(schema).getByText("Version v1 is active")).toBeInTheDocument();
  });

  it("leaves out a schema with no active version", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    expect(within(listbox).queryByText("drafted")).not.toBeInTheDocument();
  });

  it("offers leaving the category unbound", async () => {
    stubSchemas();
    const { onChange } = renderSelect("/Schemas/basic");

    const listbox = await openMenu();
    fireEvent.click(within(listbox).getByText(/None/));

    expect(onChange).toHaveBeenCalledWith("");
  });

  it("reports the schema that was picked", async () => {
    stubSchemas();
    const { onChange } = renderSelect();

    const listbox = await openMenu();
    fireEvent.click(within(listbox).getByText("Basic study"));

    expect(onChange).toHaveBeenCalledWith("/Schemas/basic");
  });

  it("keeps a binding it cannot account for selectable", async () => {
    stubSchemas();
    renderSelect("/Schemas/gone");

    const listbox = await openMenu();

    // A binding the list does not hold
    expect(within(listbox).getByText("Current binding")).toBeInTheDocument();
  });

  it("says so when the schemas cannot be loaded", async () => {
    stubFailingFetch(500);

    renderSelect();

    expect(await screen.findByText("The available schemas could not be loaded")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
  });

  it("says so when the request fails outright", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));

    renderSelect();

    expect(await screen.findByText("The available schemas could not be loaded")).toBeInTheDocument();
  });
});
