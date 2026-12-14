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

import SchemaVersionSelect from "@iap/categories/SchemaVersionSelect";
import { jsonResponse, stubFailingFetch, stubFetch } from "@iap/frontend-commons/fetch.fixture";

// The JSON of /Schemas: a titled schema, and one whose title falls back to its node name. The
// picker skips the rest: nodes that are not schemas or versions, and a schema with no versions.
const schemasJson = {
  "jcr:primaryType": "sch:SchemasHomepage",
  "notASchema": { "jcr:primaryType": "nt:unstructured" },
  "basic": {
    "jcr:primaryType": "sch:Schema",
    "@name": "basic",
    "title": "Basic study",
    "tags": ["retired"],
    "notAVersion": { "jcr:primaryType": "nt:unstructured" },
    "v10": {
      "jcr:primaryType": "sch:SchemaVersion", "@name": "v10", "@path": "/Schemas/basic/v10", "version": "10.0",
    },
    "v1": {
      "jcr:primaryType": "sch:SchemaVersion", "@name": "v1", "@path": "/Schemas/basic/v1", "version": "1.0",
      "tags": ["active"],
    },
    "v2": {
      "jcr:primaryType": "sch:SchemaVersion", "@name": "v2", "@path": "/Schemas/basic/v2", "version": "2.0",
      "tags": ["retired"],
    },
  },
  "untitled": {
    "jcr:primaryType": "sch:Schema",
    "@name": "untitled",
    "v1": { "jcr:primaryType": "sch:SchemaVersion", "@name": "v1", "@path": "/Schemas/untitled/v1" },
  },
  "empty": { "jcr:primaryType": "sch:Schema", "@name": "empty" },
};

// The tag definitions the lifecycle chips look up
const LIFECYCLE = { tags: [
  { name: "active", label: "Active", order: 15, category: ["lifecycle"] },
  { name: "retired", label: "Retired", order: 50, category: ["lifecycle"] },
], total: 2 };

const stubSchemas = () =>
  stubFetch(request => jsonResponse(request.url.includes("/Tags.search.json") ? LIFECYCLE : schemasJson));

const renderSelect = (value = "") => {
  const onChange = vi.fn();
  render(<SchemaVersionSelect value={value} onChange={onChange} />);
  return { onChange };
};

// The options only exist once the Select's menu is open
const openMenu = async () => {
  await waitFor(() => { expect(screen.getByRole("combobox")).toBeEnabled(); });
  fireEvent.mouseDown(screen.getByRole("combobox"));
  return screen.findByRole("listbox");
};

describe("SchemaVersionSelect", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("waits for the schemas before letting anything be picked", () => {
    stubSchemas();

    renderSelect();

    expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
  });

  it("asks for the schemas without inlining the workflows they reference", async () => {
    stubSchemas();

    renderSelect();

    // The URL alone, since useAuthenticatedFetch passes an init argument of its own
    await waitFor(() => {
      expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/Schemas.deep.simple.json");
    });
  });

  it("groups the versions under their schema, showing where each stands", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    const schema = within(listbox).getByText("Basic study").closest("li") as HTMLElement;
    expect(await within(schema).findByText("Retired")).toBeInTheDocument();
    const active = within(listbox).getByText("Version 1.0").closest("li") as HTMLElement;
    expect(await within(active).findByText("Active")).toBeInTheDocument();
    const retired = within(listbox).getByText("Version 2.0").closest("li") as HTMLElement;
    expect(await within(retired).findByText("Retired")).toBeInTheDocument();
  });

  it("falls back to the node name for a schema with no title, and for a version with no label", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    expect(within(listbox).getByText("untitled")).toBeInTheDocument();
    expect(within(listbox).getByText("Version v1")).toBeInTheDocument();
  });

  it("lists a schema's versions by number", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    const labels = within(listbox).getAllByText(/^Version \d/).map(label => label.textContent);
    expect(labels).toEqual(["Version 1.0", "Version 2.0", "Version 10.0"]);
  });

  it("leaves out schemas with nothing referenceable in them", async () => {
    stubSchemas();
    renderSelect();

    const listbox = await openMenu();

    // "empty" has no versions at all
    expect(within(listbox).queryByText("empty")).not.toBeInTheDocument();
  });

  it("offers leaving the category unbound", async () => {
    stubSchemas();
    const { onChange } = renderSelect("/Schemas/basic/v1");

    const listbox = await openMenu();
    fireEvent.click(within(listbox).getByText(/None/));

    expect(onChange).toHaveBeenCalledWith("");
  });

  it("reports the version that was picked", async () => {
    stubSchemas();
    const { onChange } = renderSelect();

    const listbox = await openMenu();
    fireEvent.click(within(listbox).getByText("Version 2.0"));

    expect(onChange).toHaveBeenCalledWith("/Schemas/basic/v2");
  });

  it("keeps a binding it cannot account for selectable", async () => {
    stubSchemas();
    renderSelect("/Schemas/gone/v1");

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
