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
// context pad says whether it is open. The palette and the pad lay out a DOM jsdom cannot measure.
function createMenus(selected: unknown[] = [], padOpen = false) {
  const providers: Record<string, { priority: number; provider: unknown }> = {};
  const record = (menu: string) => vi.fn((...rest: unknown[]) => {
    providers[menu] = { priority: rest.at(-2) as number, provider: rest.at(-1) };
  });
  const palette = { registerProvider: record("palette"), _rebuild: vi.fn() };
  const contextPad = { registerProvider: record("contextPad"), isOpen: vi.fn(() => padOpen), open: vi.fn() };
  const popupMenu = { registerProvider: record("popupMenu") };
  const selection = { get: () => selected };
  const elements = new ImplementedElements(palette as never, contextPad as never, popupMenu as never,
    selection as never);
  return { elements, palette, contextPad, popupMenu, providers };
}

// The ids of the entries left once the filter has run over entries of the given ids
function kept<Entry>(filter: (entries: Record<string, Entry>) => Record<string, Entry>, ids: string[]): string[] {
  return Object.keys(filter(Object.fromEntries(ids.map(id => [ id, {} as Entry ]))));
}

const START = drawnEntry("Start", "startEvent", [ "Start Event" ]);
const TIMER_START = drawnEntry("Timer start", "startEvent", [ "Start Event" ],
  { xmlChildElement: "bpmn:timerEventDefinition" });
const TIMER_CATCH = drawnEntry("Wait", "intermediateCatchEvent", [ "Intermediate Event" ],
  { xmlChildElement: "bpmn:timerEventDefinition" });
const TASK = drawnEntry("Task", "task", [ "Task" ]);
const FLOW = drawnEntry("Flow", "sequenceFlow", [ "Sequence Flow" ]);

const PALETTE = [ "hand-tool", "tool-separator", "create.start-event", "create.task", "create.subprocess-expanded",
  "create.group" ];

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

    expect(kept(elements.getPaletteEntries(), PALETTE)).toEqual([ "hand-tool", "tool-separator" ]);
  });

  it("offers in the palette only the elements the vocabulary gives a meaning", () => {
    const { elements } = createMenus();

    elements.setTypes([ START, TASK ]);

    expect(kept(elements.getPaletteEntries(), [ ...PALETTE, "create.end-event" ]))
      .toEqual([ "hand-tool", "tool-separator", "create.start-event", "create.task" ]);
  });

  it("drops an entry adding an element it does not know, whatever the vocabulary holds", () => {
    const { elements } = createMenus();

    elements.setTypes([ START, TASK ]);

    expect(kept(elements.getPaletteEntries(), [ "create.something-new" ])).toEqual([]);
  });

  it("appends only the events whose kind the vocabulary names, and always a text annotation", () => {
    const { elements } = createMenus();

    elements.setTypes([ TASK, TIMER_CATCH ]);

    expect(kept(elements.getContextPadEntries(), [ "connect", "delete", "append.append-task",
      "append.timer-intermediate-event", "append.message-intermediate-event", "append.text-annotation" ]))
      .toEqual([ "connect", "delete", "append.append-task", "append.timer-intermediate-event",
        "append.text-annotation" ]);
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
