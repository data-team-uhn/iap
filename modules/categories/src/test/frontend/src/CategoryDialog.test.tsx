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

import CategoryDialog, { SaveStepFailure, type CategorySubmission } from "@iap/categories/CategoryDialog";
import { parseCategoryTree } from "@iap/categories/categoryModel";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";

// A typed onSave mock, so the assertions on its recorded calls stay type-safe.
const onSaveMock = () => vi.fn<(submission: CategorySubmission) => Promise<void>>()
  .mockResolvedValue(undefined);

const tree = parseCategoryTree({
  "jcr:primaryType": "cat:CategoriesHomepage",
  "Retrospective": {
    "jcr:primaryType": "cat:Category",
    "@name": "Retrospective",
    "label": "Retrospective studies",
    "RetrospectiveData": {
      "jcr:primaryType": "cat:Category",
      "@name": "RetrospectiveData",
      "label": "Retrospective Data Studies",
      "schemaVersion": {
        "jcr:primaryType": "sch:SchemaVersion",
        "version": "1.0",
        "@path": "/Schemas/basic/1.0",
      },
    },
  },
  "Prospective": {
    "jcr:primaryType": "cat:Category",
    "@name": "Prospective",
    "label": "Prospective studies",
  },
});

// Answers the schema listing that the schema version picker fetches
const stubSchemasEndpoint = () =>
  stubFetch(() => jsonResponse({
    "jcr:primaryType": "sch:SchemasHomepage",
    "basic": {
      "jcr:primaryType": "sch:Schema",
      "title": "Basic schema",
      "1.0": {
        "jcr:primaryType": "sch:SchemaVersion",
        "version": "1.0",
        "tags": ["active"],
      },
    },
  }));

afterEach(() => vi.unstubAllGlobals());

describe("CategoryDialog", () => {
  it("rejects a label that duplicates a sibling's", async () => {
    stubSchemasEndpoint();
    render(
      <CategoryDialog
        mode="create"
        parentPath="/Categories"
        tree={tree}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "prospective STUDIES" } });

    expect(await screen.findByText(/already exists at the same level/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
  });

  it("saves a new category with its fields and the preset parent", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    const onClose = vi.fn();
    render(
      <CategoryDialog
        mode="create"
        parentPath="/Categories/Prospective"
        tree={tree}
        onClose={onClose}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Device trials" } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: "Trials of devices." } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith({
      fields: { label: "Device trials", description: "Trials of devices.", schemaVersion: undefined },
      parentPath: "/Categories/Prospective",
      unbindParent: false,
    });
    // Creating from a specific parent: the parent is not editable
    expect(screen.queryByLabelText(/Parent category/)).not.toBeInTheDocument();
  });

  it("warns that a bound parent loses its schema version, and asks for it to be unbound", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="create"
        parentPath="/Categories/Retrospective/RetrospectiveData"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    expect(await screen.findByText(/Retrospective Data Studies will lose its schema version/))
      .toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Chart reviews" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].unbindParent).toBe(true);
  });

  it("asks for the same unbinding when a category is moved under a bound parent", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="edit"
        node={tree[1]}
        parentPath="/Categories"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.mouseDown(screen.getByLabelText(/Parent category/));
    fireEvent.click(within(await screen.findByRole("listbox"))
      .getByText("Retrospective Data Studies"));

    expect(await screen.findByText(/Retrospective Data Studies will lose its schema version/))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].unbindParent).toBe(true);
  });

  // A top-level category names the schema a new submission under it follows, and keeps it whatever grows
  // underneath: its subcategories are what a classification picks from, not places to file submissions
  const topTree = parseCategoryTree({
    "jcr:primaryType": "cat:CategoriesHomepage",
    "Proposal": {
      "jcr:primaryType": "cat:Category",
      "@name": "Proposal",
      "label": "Research proposal",
      "schemaVersion": {
        "jcr:primaryType": "sch:SchemaVersion",
        "version": "1.0",
        "@path": "/Schemas/basic/1.0",
      },
      "Prospective": { "jcr:primaryType": "cat:Category", "@name": "Prospective", "label": "Prospective studies" },
    },
  });

  it("keeps the schema of a top-level category that gains a subcategory", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="create"
        parentPath="/Categories/Proposal"
        tree={topTree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Retrospective studies" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].unbindParent).toBe(false);
    expect(screen.queryByText(/will lose its schema version/)).not.toBeInTheDocument();
  });

  it("offers the schema picker on a top-level category that has subcategories", async () => {
    stubSchemasEndpoint();
    render(
      <CategoryDialog
        mode="edit"
        node={topTree[0]}
        parentPath="/Categories"
        tree={topTree}
        onClose={vi.fn()}
        onSave={onSaveMock()}
      />
    );

    expect(await screen.findByLabelText(/Schema version/)).toBeInTheDocument();
  });

  // Moving a top-level category out of the top level hides the picker, so the binding the admin can
  // no longer see or clear by hand is cleared for them
  it("clears the schema version of a top-level category moved out from the top level", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    const movableTree = parseCategoryTree({
      "jcr:primaryType": "cat:CategoriesHomepage",
      "Proposal": {
        "jcr:primaryType": "cat:Category",
        "@name": "Proposal",
        "label": "Research proposal",
        "schemaVersion": {
          "jcr:primaryType": "sch:SchemaVersion",
          "version": "1.0",
          "@path": "/Schemas/basic/1.0",
        },
        "Prospective": { "jcr:primaryType": "cat:Category", "@name": "Prospective", "label": "Prospective studies" },
      },
      "Other": { "jcr:primaryType": "cat:Category", "@name": "Other", "label": "Other" },
    });
    render(
      <CategoryDialog
        mode="edit"
        node={movableTree[0]}
        parentPath="/Categories"
        tree={movableTree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    expect(await screen.findByLabelText(/Schema version/)).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByLabelText(/Parent category/));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("Other"));

    expect(screen.queryByLabelText(/Schema version/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].fields.schemaVersion).toBeNull();
  });

  it("brings the schema version back when a category is moved back to the top level", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    const movableTree = parseCategoryTree({
      "jcr:primaryType": "cat:CategoriesHomepage",
      "Proposal": {
        "jcr:primaryType": "cat:Category",
        "@name": "Proposal",
        "label": "Research proposal",
        "schemaVersion": {
          "jcr:primaryType": "sch:SchemaVersion",
          "version": "1.0",
          "@path": "/Schemas/basic/1.0",
        },
      },
      "Other": { "jcr:primaryType": "cat:Category", "@name": "Other", "label": "Other" },
    });
    render(
      <CategoryDialog
        mode="edit"
        node={movableTree[0]}
        parentPath="/Categories"
        tree={movableTree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.mouseDown(screen.getByLabelText(/Parent category/));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("Other"));
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    fireEvent.mouseDown(screen.getByRole("combobox", { name: /Parent category/ }));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText(/Top level/));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    // Back to the binding it opened with, so the save leaves it as it is
    expect(onSave.mock.calls[0][0].fields.schemaVersion).toBeUndefined();
  });

  it("offers no schema picker below the top level", async () => {
    stubSchemasEndpoint();
    render(
      <CategoryDialog
        mode="edit"
        node={tree[0].children[0]}
        parentPath="/Categories/Retrospective"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSaveMock()}
      />
    );

    expect(await screen.findByLabelText(/Parent category/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Schema version/)).not.toBeInTheDocument();
  });

  it("does not offer to unbind the parent a category already sits under", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="edit"
        node={tree[0].children[0]}
        parentPath="/Categories/Retrospective"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].unbindParent).toBe(false);
    expect(screen.queryByText(/will lose its schema version/)).not.toBeInTheDocument();
  });

  it("reports a parent change so the category gets moved", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="edit"
        node={tree[1]}
        parentPath="/Categories"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.mouseDown(screen.getByLabelText(/Parent category/));
    fireEvent.click(within(await screen.findByRole("listbox"))
      .getByText("Retrospective studies"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].parentPath).toBe("/Categories/Retrospective");
  });

  it("explicitly unbinds the schema version when None is selected on a bound category", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="edit"
        node={topTree[0]}
        parentPath="/Categories"
        tree={topTree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    // Wait for the schema options to load, then pick "None"
    const select = await screen.findByLabelText(/Schema version/);
    await waitFor(() => expect(select).not.toHaveAttribute("aria-disabled"));
    fireEvent.mouseDown(select);
    fireEvent.click(within(await screen.findByRole("listbox")).getByText(/None/));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].fields.schemaVersion).toBeNull();
  });

  it("leaves an unchanged schema version binding out of the save", async () => {
    stubSchemasEndpoint();
    const onSave = onSaveMock();
    render(
      <CategoryDialog
        mode="edit"
        node={tree[0].children[0]}
        parentPath="/Categories/Retrospective"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].fields).toEqual({ label: "Renamed", description: "", schemaVersion: undefined });
  });

  it("keeps the dialog open and shows the problem when saving fails", async () => {
    stubSchemasEndpoint();
    // Worded by requestFailure before it reaches the dialog
    const onSave = vi.fn().mockRejectedValue(new Error("You do not have permission to do this. (HTTP 403)"));
    const onClose = vi.fn();
    render(
      <CategoryDialog
        mode="create"
        parentPath="/Categories"
        tree={tree}
        onClose={onClose}
        onSave={onSave}
      />
    );

    fireEvent.change(screen.getByLabelText(/Label/), { target: { value: "Something new" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    const report = await screen.findByRole("alert");
    // What did not happen, then why
    expect(report).toHaveTextContent("The category could not be created");
    expect(report).toHaveTextContent("You do not have permission to do this. (HTTP 403)");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says the changes could not be saved when editing one fails", async () => {
    stubSchemasEndpoint();
    const onSave = vi.fn().mockRejectedValue(new SaveStepFailure("update", new Error("HTTP 500")));
    render(
      <CategoryDialog
        mode="edit"
        node={tree[1]}
        parentPath="/Categories"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("The changes could not be saved")).toBeInTheDocument();
  });

  it("admits the changes were saved when only the move failed", async () => {
    stubSchemasEndpoint();
    const onSave = vi.fn().mockRejectedValue(new SaveStepFailure("move", new Error("HTTP 403")));
    render(
      <CategoryDialog
        mode="edit"
        node={tree[1]}
        parentPath="/Categories"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    fireEvent.mouseDown(await screen.findByRole("combobox", { name: /Parent category/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Retrospective studies" }));

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(
      "The changes were saved, but the category could not be moved to Retrospective studies"
    )).toBeInTheDocument();
  });

  it("names the top level as a place, not as the picker lists it", async () => {
    stubSchemasEndpoint();
    const onSave = vi.fn().mockRejectedValue(new SaveStepFailure("move", new Error("HTTP 403")));
    render(
      <CategoryDialog
        mode="edit"
        node={tree[0].children[0]}
        parentPath="/Categories/Retrospective"
        tree={tree}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );
    fireEvent.mouseDown(await screen.findByRole("combobox", { name: /Parent category/ }));
    fireEvent.click(await screen.findByRole("option", { name: "— Top level —" }));

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/could not be moved to the top level/)).toBeInTheDocument();
  });
});
