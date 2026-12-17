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

import { type ComponentProps } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import ConditionDialog from "@iap/conditions/ConditionDialog";
import { CATALOGUE, catalogueFetch } from "@iap/conditions/conditionTypes.fixture";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { REQUIRED_PROBLEM } from "@iap/frontend-commons/inputs/values";
import { stubPhone } from "@iap/frontend-commons/phone.fixture";

// The candidates of a `field` source: fields of the content the condition is on, with what each holds
const FIELDS = [
  { value: "age", label: "age", type: "long", multiple: false },
  { value: "weight", label: "weight", type: "double", multiple: false },
  { value: "colours", label: "colours", type: "text", multiple: true,
    choices: [ { value: "red", label: "Red" }, { value: "blue", label: "Blue" } ] },
  { value: "size", label: "size", type: "text", multiple: false,
    choices: [ { value: "s", label: "Small" }, { value: "l", label: "Large" } ] },
  { value: "due", label: "due", type: "date", multiple: false },
  { value: "consent", label: "consent", type: "boolean", multiple: false },
  { value: "notes", label: "notes", type: "text", multiple: true },
  { value: "free", label: "free", multiple: false },
];
const PATH = "/Content/part";
// The catalogue, plus the `field` source, ordered before the others
const WITH_FIELDS = { ...CATALOGUE, items: { ...CATALOGUE.items, Sources: [
  { name: "field", label: "A field", valueLabel: "Field", phrase: "the field {label}", offered: true, order: 5,
    candidates: "{+path}.conditionCandidates.json?source=field" },
  ...CATALOGUE.items.Sources,
] } };

const renderDialog = async (props: Partial<ComponentProps<typeof ConditionDialog>> = {},
  catalogue: unknown = WITH_FIELDS) => {
  const candidates = { [`${PATH}.conditionCandidates.json?source=field`]: FIELDS };
  vi.stubGlobal("fetch", vi.fn(catalogueFetch(candidates, catalogue)));
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={appTheme} defaultMode="light">
      <ConditionDialog title="When it applies" path={PATH} onSave={onSave} onClose={onClose} {...props} />
    </ThemeProvider>
  );
  const dialog = screen.getByRole("dialog");
  // Waits until the condition types have loaded
  await within(dialog).findAllByRole("button", { name: "Add a condition" });
  return { onSave, onClose, dialog };
};

const pick = async (scope: HTMLElement, label: string, option: string) => {
  fireEvent.mouseDown(within(scope).getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};

const conditions = (dialog: HTMLElement) => within(dialog).getAllByRole("group", { name: "Condition" });

const single = (comparator: string, a: Record<string, unknown>, b?: Record<string, unknown>) => ({
  "jcr:primaryType": "cond:SingleCondition", "sling:resourceSuperType": "cond/Condition", comparator,
  "operandA": { "jcr:primaryType": "cond:ConditionOperand", ...a },
  ...b ? { operandB: { "jcr:primaryType": "cond:ConditionOperand", ...b } } : {},
});

const field = (name: string) => ({ source: "field", value: [ name ] });

const ANY_OF_TWO = {
  "jcr:primaryType": "cond:ConditionGroup", "sling:resourceSuperType": "cond/Condition", "requireAll": false,
  "first": single("is empty", field("age")),
  "second": single("includes", { source: "tags" }, { value: [ "urgent" ] }),
};

// The summary above the conditions, if there is one
const summary = (dialog: HTMLElement) => within(dialog).queryByText(/^Only when/)?.textContent;

describe("ConditionDialog", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts with no condition, which always applies", async () => {
    const { dialog } = await renderDialog();

    expect(within(dialog).getByText("No condition. It always applies.")).toBeInTheDocument();
    expect(summary(dialog)).toBeUndefined();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Clear all conditions" })).not.toBeInTheDocument();
  });

  it("builds a condition from sensible defaults, summing it up only once it is complete", async () => {
    const { dialog, onSave, onClose } = await renderDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    const [ condition ] = conditions(dialog);
    expect(within(condition).getByRole("combobox", { name: "Compare" })).toHaveTextContent("A field");
    expect(within(condition).getByRole("combobox", { name: "Comparison" })).toHaveTextContent("is");
    expect(within(condition).getByRole("combobox", { name: "Compared with" })).toHaveTextContent("A specific value");
    // A value waits for what it is compared with
    expect(within(condition).getByRole("textbox", { name: "Value" })).toBeDisabled();
    expect(summary(dialog)).toBeUndefined();

    await pick(condition, "Field", "age");
    await pick(condition, "Comparison", "is at least");
    const value = within(condition).getByRole("textbox", { name: "Value" });
    expect(value).toBeRequired();
    expect(value).toHaveAttribute("inputmode", "numeric");
    // A number still being typed, such as "-", is not flagged, but it cannot be saved
    fireEvent.change(value, { target: { value: "-" } });
    expect(within(condition).queryByText("Enter a whole number.")).not.toBeInTheDocument();
    expect(summary(dialog)).toBeUndefined();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(value, { target: { value: "18" } });
    expect(summary(dialog)).toBe("Only when the field age is at least 18");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByRole("button", { name: "Saving…" })).toBeDisabled();

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({
      "jcr:primaryType": "cond:ConditionGroup", "requireAll": true,
      "condition1": {
        "jcr:primaryType": "cond:SingleCondition", "comparator": "greater or equal",
        "operandA": { "jcr:primaryType": "cond:ConditionOperand", "source": "field", "value": [ "age" ] },
        "operandB": { "jcr:primaryType": "cond:ConditionOperand", "source": "literal", "value": [ 18 ] },
      },
    }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("edits a stored condition: which must be true, how they are joined, and what they hold", async () => {
    const { dialog, onSave } = await renderDialog({ condition: ANY_OF_TWO });

    expect(summary(dialog)).toBe("Only when the field age is empty or the tag list includes “Urgent”");
    expect(within(dialog).getByRole("button", { name: "Any" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByText("Or")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "All" }));
    // Choosing what is already chosen changes nothing
    fireEvent.click(within(dialog).getByRole("button", { name: "All" }));
    expect(within(dialog).getByText("And")).toBeInTheDocument();
    expect(summary(dialog)).toMatch(/is empty and the tag list/);

    await pick(conditions(dialog)[1], "Comparison", "includes any of");
    fireEvent.click(within(conditions(dialog)[0]).getByRole("button", { name: "Remove this condition" }));
    expect(within(dialog).queryByRole("button", { name: "All" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText("And")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      requireAll: true,
      condition1: expect.objectContaining({ comparator: "includes any" }) as unknown,
    })));
  });

  it("shows a stored value that is no longer among the choices for what it is", async () => {
    const { dialog } = await renderDialog({ condition: single("equals", field("consent"), { value: [ "maybe" ] }) });

    expect(within(dialog).getByRole("combobox", { name: "Value" })).toHaveTextContent("maybe");
    expect(within(dialog).getByText("Choose yes or no.")).toBeInTheDocument();
  });

  it("clears all conditions", async () => {
    const { dialog, onSave } = await renderDialog({ condition: ANY_OF_TWO });

    fireEvent.click(within(dialog).getByRole("button", { name: "Clear all conditions" }));
    expect(within(dialog).getByRole("button", { name: "Clearing…" })).toBeDisabled();

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });

  it("offers the choices as soon as what is compared has some, and counts several values", async () => {
    const { dialog, onSave } = await renderDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    const [ condition ] = conditions(dialog);
    expect(within(condition).queryByRole("combobox", { name: "Using" })).not.toBeInTheDocument();
    await pick(condition, "Field", "colours");
    // Already open, on the choices
    fireEvent.click(await screen.findByRole("option", { name: "Red" }));
    await pick(condition, "Comparison", "includes any of");
    await pick(condition, "Values", "Blue");
    expect(summary(dialog)).toBe("Only when the field colours includes any of “Red”, “Blue”");
    // Down to one value, for a comparison taking one
    await pick(condition, "Comparison", "is not");
    expect(summary(dialog)).toBe("Only when the field colours is not “Red”, “Blue”");

    await pick(condition, "Using", "The number of values");
    await pick(condition, "Comparison", "is more than");
    fireEvent.change(within(condition).getByRole("textbox", { name: "Value" }), { target: { value: "1" } });
    expect(summary(dialog)).toBe("Only when the number of values in the field colours is more than 1");
    await pick(condition, "Using", "The values");
    // Picking "The values" fills the field, so leaving it shows no required problem
    fireEvent.blur(within(condition).getByRole("combobox", { name: "Using" }));
    expect(within(condition).queryByText(REQUIRED_PROBLEM)).not.toBeInTheDocument();
    expect(within(condition).getByRole("combobox", { name: "Comparison" })).toHaveTextContent("is");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("types in several values where there are no choices", async () => {
    const { dialog } = await renderDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    const [ condition ] = conditions(dialog);
    await pick(condition, "Field", "notes");
    await pick(condition, "Comparison", "includes all of");
    expect(within(condition).getByRole("combobox", { name: "Compared with" })).toHaveTextContent("Specific values");
    const values = within(condition).getByRole("combobox", { name: "Values" });
    fireEvent.change(values, { target: { value: "late" } });
    fireEvent.keyDown(values, { key: "Enter" });

    expect(summary(dialog)).toBe("Only when the field notes includes “late”");
  });

  it("asks for a single value as its type calls for, starting from yes, or for none", async () => {
    const { dialog } = await renderDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    const [ condition ] = conditions(dialog);
    await pick(condition, "Field", "consent");
    expect(summary(dialog)).toBe("Only when the field consent is “Yes”");
    // Its choices are offered at once
    fireEvent.click(await screen.findByRole("option", { name: "No" }));
    expect(summary(dialog)).toBe("Only when the field consent is “No”");

    await pick(condition, "Field", "size");
    fireEvent.click(await screen.findByRole("option", { name: "Large" }));
    expect(summary(dialog)).toBe("Only when the field size is “Large”");

    await pick(condition, "Field", "due");
    const date = within(condition).getByLabelText(/Value/);
    expect(date).toHaveAttribute("type", "date");
    fireEvent.change(date, { target: { value: "2026-09-29" } });
    expect(summary(dialog)).toBe("Only when the field due is “2026-09-29”");
    fireEvent.change(date, { target: { value: "" } });
    expect(summary(dialog)).toBeUndefined();

    await pick(condition, "Field", "weight");
    expect(within(condition).getByRole("textbox", { name: "Value" })).toHaveAttribute("inputmode", "decimal");

    await pick(condition, "Field", "free");
    expect(within(condition).getByRole("textbox", { name: "Value" })).not.toHaveAttribute("inputmode");

    await pick(condition, "Comparison", "is empty");
    expect(within(condition).queryByRole("combobox", { name: "Compared with" })).not.toBeInTheDocument();
  });

  it("compares with what another source reads", async () => {
    const { dialog } = await renderDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    const [ condition ] = conditions(dialog);
    await pick(condition, "Compare", "A property");
    const property = within(condition).getByRole("textbox", { name: "Property" });
    expect(property).toBeRequired();
    fireEvent.change(property, { target: { value: "status" } });
    fireEvent.change(property, { target: { value: "" } });
    fireEvent.change(property, { target: { value: "status" } });
    await pick(condition, "Compared with", "The tags");
    expect(summary(dialog)).toBe("Only when the status is the tag list");
    await pick(condition, "Compared with", "A field");
    await pick(condition, "Field", "age");
    expect(summary(dialog)).toBe("Only when the status is the field age");
    // Once what is compared changes, what it is compared with stays when it is not a value
    await pick(condition, "Compare", "The tags");
    expect(summary(dialog)).toBe("Only when the tag list is the field age");
  });

  it("keeps groups inside groups, each of which closes to what it says", async () => {
    const { dialog } = await renderDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a group" }));
    const nested = within(dialog).getByRole("group", { name: "Group of conditions" });
    fireEvent.click(within(nested).getByRole("button", { name: "Add a condition" }));
    expect(within(nested).getAllByRole("group", { name: "Condition" })).toHaveLength(2);
    fireEvent.click(within(nested).getByRole("button", { name: "Any" }));
    expect(within(nested).getByText("Or")).toBeInTheDocument();

    fireEvent.click(within(nested).getAllByRole("button", { name: "Collapse this group" })[0]);
    expect(within(nested).getByText("Some of these are not complete yet.")).toBeInTheDocument();
    expect(within(nested).queryByRole("group", { name: "Condition" })).not.toBeInTheDocument();
    fireEvent.click(within(nested).getByRole("button", { name: "Expand this group" }));
    fireEvent.click(within(nested).getAllByRole("button", { name: "Remove this condition" })[0]);
    fireEvent.click(within(nested).getAllByRole("button", { name: "Remove this condition" })[0]);
    fireEvent.click(within(nested).getByRole("button", { name: "Collapse this group" }));
    expect(within(nested).getByText("No condition yet.")).toBeInTheDocument();
    fireEvent.click(within(nested).getByRole("button", { name: "Expand this group" }));

    fireEvent.click(within(nested).getByRole("button", { name: "Add a group" }));
    expect(within(nested).getAllByRole("group", { name: "Group of conditions" })).toHaveLength(1);
    fireEvent.click(within(nested).getAllByRole("button", { name: "Remove this group" })[0]);
    expect(within(dialog).queryByRole("group", { name: "Group of conditions" })).not.toBeInTheDocument();
  });

  it("closes a complete group to what it says, and the top to nothing more than the summary", async () => {
    const { dialog } = await renderDialog({ condition: {
      ...ANY_OF_TWO,
      "third": { "jcr:primaryType": "cond:ConditionGroup", "sling:resourceSuperType": "cond/Condition",
        "requireAll": true, "only": single("is empty", field("due")) },
    } });

    const nested = within(dialog).getByRole("group", { name: "Group of conditions" });
    fireEvent.click(within(nested).getByRole("button", { name: "Collapse this group" }));
    expect(within(nested).getByText("the field due is empty")).toBeInTheDocument();

    fireEvent.click(within(dialog).getAllByRole("button", { name: "Collapse this group" })[0]);
    expect(within(dialog).queryByRole("group", { name: "Condition" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/not complete yet/)).not.toBeInTheDocument();
    expect(summary(dialog)).toMatch(/^Only when/);
  });

  it("keeps what it does not know, and saves only once it is gone", async () => {
    const { dialog, onSave } = await renderDialog({
      condition: {
        "jcr:primaryType": "cond:ConditionGroup", "sling:resourceSuperType": "cond/Condition", "requireAll": true,
        "odd": { "jcr:primaryType": "cond:Strange", "sling:resourceSuperType": "cond/Condition" },
        "known": single("sounds like", { source: "elsewhere", value: [ "x" ], aggregate: "median" },
          { value: [ "y" ] }),
      },
    });

    expect(within(dialog).getByText(/of a kind this editor does not know/)).toBeInTheDocument();
    const known = conditions(dialog)[0];
    expect(within(known).getByRole("combobox", { name: "Compare" })).toHaveTextContent("elsewhere");
    expect(within(known).getByRole("combobox", { name: "Using" })).toHaveTextContent("median");
    expect(within(known).getByRole("combobox", { name: "Comparison" })).toHaveTextContent("sounds like");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.click(within(dialog).getAllByRole("button", { name: "Remove this condition" })[0]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      condition1: expect.objectContaining({ comparator: "sounds like" }) as unknown,
    })));
  });

  it("names what a source reads as text when it lists nothing, and reports a refused save", async () => {
    const { dialog, onClose } = await renderDialog({ onSave: vi.fn().mockRejectedValue(new Error("Refused")) });

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));
    await pick(dialog, "Compare", "A property");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Property" }), { target: { value: "status" } });
    await pick(dialog, "Comparison", "is not empty");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByText("Refused")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers nothing to compare when the catalogue lists no source", async () => {
    const { dialog } = await renderDialog({}, { ...CATALOGUE, items: { ...CATALOGUE.items, Sources: [] } });

    fireEvent.click(within(dialog).getByRole("button", { name: "Add a condition" }));

    expect(within(dialog).getByRole("combobox", { name: "Compare" })).toHaveTextContent("literal");
  });

  it("waits for what conditions can say before building one", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(<ConditionDialog title="When it applies" path={PATH} onSave={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByRole("progressbar", { name: "Loading what conditions can say" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  describe("on a phone", () => {
    beforeEach(() => stubPhone());
    afterEach(() => vi.unstubAllGlobals());

    it("removes a condition or a group with what it says, at the end of what it removes", async () => {
      const { dialog } = await renderDialog();

      fireEvent.click(within(dialog).getByRole("button", { name: "Add a group" }));
      const nested = within(dialog).getByRole("group", { name: "Group of conditions" });
      const condition = within(nested).getByRole("group", { name: "Condition" });
      const removeCondition = within(condition).getByRole("button", { name: "Remove this condition" });
      expect(removeCondition).toHaveTextContent("Remove this condition");
      expect(condition.lastElementChild?.lastElementChild).toBe(removeCondition);
      const removeGroup = within(nested).getByRole("button", { name: "Remove this group" });
      expect(within(nested).getByRole("button", { name: "Add a group" }).nextElementSibling).toBe(removeGroup);

      fireEvent.click(removeCondition);
      expect(within(nested).queryByRole("group", { name: "Condition" })).not.toBeInTheDocument();
      fireEvent.click(removeGroup);
      await waitFor(() => {
        expect(within(dialog).queryByRole("group", { name: "Group of conditions" })).not.toBeInTheDocument();
      });
    });
  });
});
