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

import { describe, expect, it, vi } from "vitest";

import implementedElementsModule, { ImplementedElements } from "@iap/workflows/implementedElements";

import { drawnEntry } from "./vocabulary.fixture";

// The menus bpmn-js would fill, standing in for diagram-js's own: each records the provider it is given, and the
// context pad says whether it is open. The palette and the pad lay out a DOM jsdom cannot measure. The rules attach
// an event to the tasks given.
function createMenus(selected: unknown[] = [], padOpen = false, hosts: unknown[] = []) {
  const providers: Record<string, { priority: number; provider: unknown }> = {};
  const record = (menu: string) => vi.fn((...rest: unknown[]) => {
    providers[menu] = { priority: rest.at(-2) as number, provider: rest.at(-1) };
  });
  const palette = { registerProvider: record("palette"), _rebuild: vi.fn() };
  const contextPad = { registerProvider: record("contextPad"), isOpen: vi.fn(() => padOpen), open: vi.fn() };
  const popupMenu = { registerProvider: record("popupMenu") };
  const selection = { get: () => selected };
  const eventBus = { fire: vi.fn() };
  const rules = { allowed: vi.fn((_action: string, { target }: { target: unknown }) => hosts.includes(target) && "attach") };
  const moddle = { create: (name: string) => ({ $type: name }) };
  const elements = new ImplementedElements(palette as never, contextPad as never, popupMenu as never,
    selection as never, eventBus as never, rules as never, moddle as never);
  return { elements, palette, contextPad, popupMenu, eventBus, rules, providers };
}

// The ids of the entries left once the filter has run over entries of the given ids
function kept<Entry>(filter: (entries: Record<string, Entry>) => Record<string, Entry>, ids: string[]): string[] {
  return Object.keys(filter(Object.fromEntries(ids.map(id => [ id, {} as Entry ]))));
}

const START = drawnEntry("Start", "startEvent", [ "Start Event" ]);
const TIMER_START = drawnEntry("Timer start", "startEvent", [ "Start Event" ],
  { xmlChildElement: "bpmn:timerEventDefinition" });
const TASK = drawnEntry("Task", "task", [ "Task" ]);
const FLOW = drawnEntry("Flow", "sequenceFlow", [ "Sequence Flow" ]);
const DEADLINE = drawnEntry("Deadline", "boundaryEvent", [ "Boundary Event" ],
  { xmlChildElement: "bpmn:timerEventDefinition" });

const PALETTE = [ "hand-tool", "lasso-tool", "space-tool", "global-connect-tool", "tool-separator", "create.start-event",
  "create.task", "create.group" ];
const TOOLS = [ "hand-tool", "lasso-tool", "global-connect-tool", "tool-separator" ];

// What bpmn-js offers on a step a flow can leave
const STEP_PAD = [ "append.end-event", "append.append-task", "append.text-annotation", "delete", "connect" ];
const REVIEW = { id: "review", type: "bpmn:Task", businessObject: { $type: "bpmn:Task" } } as never;
const FLOW_ELEMENT = {
  id: "flow", type: "bpmn:SequenceFlow", source: REVIEW, target: REVIEW, businessObject: { $type: "bpmn:SequenceFlow" },
} as never;

describe("ImplementedElements", () => {
  it("is a bpmn-js module that starts with the modeler", () => {
    expect(implementedElementsModule).toEqual({
      __init__: [ "implementedElements" ],
      implementedElements: [ "type", ImplementedElements ],
    });
  });

  it("filters the palette, the context pad and the replace menu after bpmn-js has filled them", () => {
    const { elements, providers } = createMenus();

    expect(providers.palette).toEqual({ priority: 500, provider: elements });
    expect(providers.contextPad).toEqual({ priority: 500, provider: elements });
    expect(providers.popupMenu).toEqual({ priority: 500, provider: elements });
  });

  it("offers only the tools until the vocabulary arrives", () => {
    const { elements } = createMenus();

    expect(kept(elements.getPaletteEntries(), PALETTE)).toEqual(TOOLS);
  });

  it("offers the tools and a start event in the palette, whatever else the vocabulary holds", () => {
    const { elements } = createMenus();

    elements.setTypes([ START, TASK ]);

    expect(kept(elements.getPaletteEntries(), PALETTE)).toEqual([ ...TOOLS, "create.start-event" ]);
  });

  it("offers one entry for appending any step, beside the text annotation", () => {
    const { elements } = createMenus();

    elements.setTypes([ TASK ]);

    expect(kept(elements.getContextPadEntries(REVIEW), STEP_PAD))
      .toEqual([ "pick-step", "append.text-annotation", "delete", "connect" ]);
  });

  it("offers no step to append until the vocabulary arrives", () => {
    const { elements } = createMenus();

    expect(kept(elements.getContextPadEntries(REVIEW), STEP_PAD)).toEqual([ "append.text-annotation", "delete", "connect" ]);
  });

  it("offers no step to append where bpmn-js offers none, as on an end event", () => {
    const { elements } = createMenus();

    elements.setTypes([ TASK ]);

    expect(kept(elements.getContextPadEntries(REVIEW), [ "append.text-annotation", "delete" ]))
      .toEqual([ "append.text-annotation", "delete" ]);
    expect(kept(elements.getContextPadEntries(REVIEW), [ "append.compensation-activity" ])).toEqual([]);
  });

  it("offers to attach an event to a task bpmn-js would attach one to", () => {
    const { elements, rules } = createMenus([], false, [ REVIEW ]);

    elements.setTypes([ TASK, DEADLINE ]);

    expect(kept(elements.getContextPadEntries(REVIEW), STEP_PAD))
      .toEqual([ "pick-step", "attach-event", "append.text-annotation", "delete", "connect" ]);
    expect(rules.allowed).toHaveBeenCalledWith("shape.attach",
      { shape: { businessObject: { $type: "bpmn:BoundaryEvent" } }, target: REVIEW });
  });

  it.each([
    [ "a task bpmn-js would attach none to", [], [ DEADLINE ] ],
    [ "a vocabulary with no boundary event", [ REVIEW ], [ TASK ] ],
  ])("offers no event to attach for %s", (_case, hosts, types) => {
    const { elements } = createMenus([], false, hosts);

    elements.setTypes(types);

    expect(kept(elements.getContextPadEntries(REVIEW), [ "delete" ])).toEqual([ "delete" ]);
  });

  it.each([
    [ "append", REVIEW, STEP_PAD, "pick-step", "Append step", { after: REVIEW } ],
    [ "insert", FLOW_ELEMENT, [ "delete" ], "pick-step", "Insert step", { into: FLOW_ELEMENT } ],
    [ "attach", REVIEW, [ "delete" ], "attach-event", "Attach event", { on: REVIEW } ],
  ])("asks which step to %s, saying where the entry clicked is", (_verb, element, ids, entryId, title, place) => {
    const { elements, eventBus } = createMenus([], false, [ REVIEW ]);
    elements.setTypes([ TASK, DEADLINE ]);
    const entries = elements.getContextPadEntries(element)(Object.fromEntries(ids.map(id => [ id, {} as never ])));
    const entry = entries[entryId];
    const button = document.createElement("div");

    (entry.action as { click: (event: unknown) => void }).click({ target: button });

    expect(entry.title).toBe(title);
    expect(eventBus.fire)
      .toHaveBeenCalledExactlyOnceWith("iap.step.pick", { place, anchor: button.getBoundingClientRect() });
  });

  it("offers as replacements only the elements the vocabulary gives a meaning", () => {
    const { elements } = createMenus();

    elements.setTypes([ START, TIMER_START ]);

    expect(kept(elements.getPopupMenuEntries(), [ "replace-with-none-start", "replace-with-timer-start",
      "replace-with-message-start", "replace-with-task" ]))
      .toEqual([ "replace-with-none-start", "replace-with-timer-start" ]);
  });

  it("turns a sequence flow into a default flow, but never into one with a BPMN condition", () => {
    const { elements } = createMenus();

    elements.setTypes([ FLOW ]);

    expect(kept(elements.getPopupMenuEntries(), [ "replace-with-sequence-flow", "replace-with-default-flow",
      "replace-with-conditional-flow" ]))
      .toEqual([ "replace-with-sequence-flow", "replace-with-default-flow" ]);
  });

  it("redraws the palette when the vocabulary arrives", () => {
    const { elements, palette } = createMenus();

    elements.setTypes([ TASK ]);

    expect(palette._rebuild).toHaveBeenCalledOnce();
  });

  it("reopens an open context pad on what is selected, so it offers what the vocabulary allows", () => {
    const shape = { id: "review" };
    const { elements, contextPad } = createMenus([ shape ], true);

    elements.setTypes([ TASK ]);

    expect(contextPad.open).toHaveBeenCalledWith(shape, true);
  });

  it("reopens a context pad open on several elements on all of them", () => {
    const selected = [ { id: "review" }, { id: "approve" } ];
    const { elements, contextPad } = createMenus(selected, true);

    elements.setTypes([ TASK ]);

    expect(contextPad.open).toHaveBeenCalledWith(selected, true);
  });

  it("leaves a closed context pad closed", () => {
    const { elements, contextPad } = createMenus([ { id: "review" } ]);

    elements.setTypes([ TASK ]);

    expect(contextPad.open).not.toHaveBeenCalled();
  });
});
