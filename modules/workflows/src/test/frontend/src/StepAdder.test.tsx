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

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import StepAdder from "@iap/workflows/StepAdder";

import { createCanvas } from "./canvas.fixture";
import { Themed } from "./parameterField.fixture";
import { bpmnElement, drawnEntry } from "./vocabulary.fixture";

const TASK = drawnEntry("Task", "task", [ "Task" ], { label: "Plain task" });
const REVIEW = { id: "review", businessObject: bpmnElement("Task", { name: "Review" }) };
const UNNAMED = { id: "unnamed", businessObject: bpmnElement("Task") };
const UNKNOWN = { id: "unknown", businessObject: bpmnElement("SubProcess") };
const AFTER_REVIEW = { after: REVIEW };

// The popover once the context pad has asked for a step to add there
const openPicker = async (place: object = AFTER_REVIEW) => {
  const stepAdditions = { add: vi.fn() };
  const canvas = { focus: vi.fn() };
  const { viewer, fire } = createCanvas({ stepAdditions, canvas });
  render(<Themed><StepAdder viewer={viewer} types={[ TASK ]} /></Themed>);
  await fire("iap.step.pick", { place, anchor: new DOMRect(10, 10, 20, 20) });
  return { stepAdditions, canvas, fire };
};

const search = () => screen.queryByRole("combobox");

describe("StepAdder", () => {
  it("shows nothing without a canvas", () => {
    render(<StepAdder viewer={null} types={[ TASK ]} />);

    expect(search()).not.toBeInTheDocument();
  });

  it.each([
    [ "a named step", AFTER_REVIEW, "Append after Review" ],
    [ "an unnamed step", { after: UNNAMED }, "Append after Plain task" ],
    [ "a step with no meaning", { after: UNKNOWN }, "Append after this step" ],
    [ "a flow", { into: { source: REVIEW, target: UNNAMED } }, "Insert between Review and Plain task" ],
    [ "a task an event is attached to", { on: REVIEW }, "Attach to Review" ],
  ])("says where the step goes, for %s", async (_what, place, title) => {
    await openPicker(place);

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  });

  it("adds the step picked there, and closes", async () => {
    const { stepAdditions } = await openPicker();

    await userEvent.type(search()!, "plain{Enter}");

    expect(stepAdditions.add).toHaveBeenCalledExactlyOnceWith(AFTER_REVIEW, TASK, [ TASK ]);
    expect(search()).not.toBeInTheDocument();
  });

  it("gives the canvas the focus back on Escape", async () => {
    const { canvas, stepAdditions } = await openPicker();

    await userEvent.keyboard("{Escape}");

    expect(search()).not.toBeInTheDocument();
    expect(canvas.focus).toHaveBeenCalledOnce();
    expect(stepAdditions.add).not.toHaveBeenCalled();
  });

  it.each([ "selection.changed", "canvas.viewbox.changed" ])("closes on %s", async change => {
    const { fire } = await openPicker();

    await fire(change, { newSelection: [] });

    expect(search()).not.toBeInTheDocument();
  });

  it("closes on a click elsewhere", async () => {
    await openPicker();

    await userEvent.click(document.body);

    expect(search()).not.toBeInTheDocument();
  });

  it("stays open for the pad entry that asks for it again, and closes for the pad's other entries", async () => {
    const pad = document.createElement("div");
    pad.className = "djs-context-pad";
    pad.innerHTML = `<div class="entry" data-action="attach-event"><svg></svg></div><div class="entry" data-action="delete"></div>`;
    document.body.append(pad);
    await openPicker();

    await userEvent.click(pad.querySelector("svg")!);
    expect(search()).toBeInTheDocument();

    await userEvent.click(pad.querySelector("[data-action=delete]")!);
    expect(search()).not.toBeInTheDocument();
    pad.remove();
  });
});
