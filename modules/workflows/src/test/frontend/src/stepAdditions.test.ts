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

// Covers which steps are offered where, and what adding one asks of bpmn-js. Its drawing services are stood in for,
// since jsdom cannot lay out a canvas.

import { Injector } from "didi";

import stepAdditionsModule, { stepsFor } from "@iap/workflows/stepAdditions";
import type { StepAdditions, StepPlace } from "@iap/workflows/stepAdditions";

import { createCanvas } from "./canvas.fixture";
import { bpmnElement, drawnEntry, type } from "./vocabulary.fixture";

const event = (name: string, xmlElement: string, kind?: string) => drawnEntry(name, xmlElement, [ "Event" ],
  kind === undefined ? {} : { xmlChildElement: `bpmn:${kind}EventDefinition`, priority: 10 });

const TASK = drawnEntry("Task", "task", [ "Task" ]);
const RECEIVE = drawnEntry("Receive", "receiveTask", [ "Task" ]);
const END = event("End", "endEvent");
const TIMER_CATCH = event("Wait", "intermediateCatchEvent", "timer");
const PLAIN_CATCH = event("Catch", "intermediateCatchEvent");
const EVENT_GATEWAY = drawnEntry("EventGateway", "eventBasedGateway", [ "Gateway" ]);
const ADD_TAG = type("AddTag", { xmlExtensionElement: "addTag" });
const DEADLINE = event("Deadline", "boundaryEvent", "timer");
const NOT_ADDED = [ event("Start", "startEvent"), DEADLINE, drawnEntry("Flow", "sequenceFlow", [ "Flow" ]) ];
const TYPES = [ TASK, RECEIVE, END, TIMER_CATCH, PLAIN_CATCH, EVENT_GATEWAY, ...NOT_ADDED ];

const drawn = (modelName: string, extra = {}) => ({ id: modelName, businessObject: bpmnElement(modelName), ...extra });
const after = (source: object) => ({ after: source }) as StepPlace;
const into = (source: object, target: object, extra = {}) => ({ into: { source, target, ...extra } }) as StepPlace;
const on = (task: object) => ({ on: task }) as StepPlace;
const offered = (place: StepPlace) => stepsFor(place, TYPES).map(entry => entry.name);

describe("stepsFor", () => {
  it("appends anything that can follow a step", () => {
    expect(offered(after(drawn("Task")))).toEqual([ "Task", "Receive", "End", "Wait", "Catch", "EventGateway" ]);
  });

  it("appends only what waits for something after an event-based gateway", () => {
    expect(offered(after(drawn("EventBasedGateway")))).toEqual([ "Receive", "Wait" ]);
  });

  it("inserts neither an end event nor an event-based gateway before a step that does not wait", () => {
    expect(offered(into(drawn("Task"), drawn("Task")))).toEqual([ "Task", "Receive", "Wait", "Catch" ]);
  });

  it.each([
    [ "a receive task", drawn("ReceiveTask") ],
    [ "a timer", { businessObject: bpmnElement("IntermediateCatchEvent",
      { eventDefinitions: [ bpmnElement("TimerEventDefinition") ] }) } ],
  ])("inserts an event-based gateway before %s", (_what, target) => {
    expect(offered(into(drawn("Task"), target))).toContain("EventGateway");
  });

  it("attaches only boundary events to a task", () => {
    expect(offered(on(drawn("Task")))).toEqual([ "Deadline" ]);
  });

  it("leaves out a boundary event another one always outranks", () => {
    const outranked = event("Outranked", "boundaryEvent", "timer");

    expect(stepsFor(on(drawn("Task")), [ { ...outranked, priority: 1 }, DEADLINE ]).map(entry => entry.name))
      .toEqual([ "Deadline" ]);
  });

  it("leaves out an abstract entry", () => {
    expect(stepsFor(after(drawn("Task")), [ { ...TASK, abstract: true }, END ]).map(entry => entry.name))
      .toEqual([ "End" ]);
  });

  it("leaves out an entry another one always outranks", () => {
    const outranked = type("Outranked", { priority: 1 });
    const offers = stepsFor(after(drawn("Task")), [ outranked, type("Winner") ]);

    expect(offers.map(entry => entry.name)).toEqual([ "Winner" ]);
  });
});

const SHAPE_SIZE = { width: 100, height: 80 };

// The service on a canvas whose drawing services record what they are asked
const createAdditions = () => {
  const added = drawn("ServiceTask", { id: "added" });
  const modeling = {
    appendShape: vi.fn(() => added),
    createShape: vi.fn(() => added),
    updateModdleProperties: vi.fn(),
  };
  const elementFactory = { createShape: vi.fn((target: object) => ({ ...target, ...SHAPE_SIZE })) };
  const spaceTool = {
    calculateAdjustments: vi.fn(() => ({ movingShapes: [ "moved" ], resizingShapes: [] })),
    makeSpace: vi.fn(),
  };
  const moddle = {
    create: (name: string, attributes: object) => ({ $type: name, ...attributes }),
    createAny: (name: string) => ({ $type: name }),
  };
  const canvas = createCanvas({ modeling, elementFactory, spaceTool, moddle, bpmnjs: { getDefinitions: () => ({}) } });
  const services = [ "eventBus", "commandStack" ].map(name => [ name, [ "value", canvas.viewer.get(name) ] ]);
  const additions = new Injector([ Object.fromEntries(services) as never, stepAdditionsModule ])
    .get<StepAdditions>("stepAdditions");
  return { ...canvas, additions, added, modeling, elementFactory, spaceTool };
};

describe("StepAdditions", () => {
  it("appends the step where bpmn-js would place it, with the markup that names the entry", () => {
    const {
      additions,
      eventBus,
      added,
      modeling,
      elementFactory,
    } = createAdditions();
    const source = drawn("Task", { parent: "process" });
    eventBus.on("autoPlace", () => ({ x: 300, y: 100 }));

    additions.add(after(source), ADD_TAG, [ ADD_TAG ]);

    expect(elementFactory.createShape)
      .toHaveBeenCalledWith({ type: "bpmn:ServiceTask", eventDefinitionType: undefined });
    expect(modeling.appendShape)
      .toHaveBeenCalledWith(source, expect.objectContaining(SHAPE_SIZE), { x: 300, y: 100 }, "process");
    expect(modeling.updateModdleProperties).toHaveBeenCalledWith(added, added.businessObject, expect.objectContaining({
      extensionElements: { $type: "bpmn:ExtensionElements", values: [ { $type: "iap:addTag" } ] },
    }));
  });

  it("is one step to undo, and hands the step over for naming once it is done", () => {
    const {
      additions,
      eventBus,
      commandStack,
      added,
    } = createAdditions();
    const source = drawn("Task");
    const changesWhenEnded: boolean[] = [];
    const changed = vi.fn();
    const ended = vi.fn();
    eventBus.on("commandStack.changed", changed);
    eventBus.on("autoPlace.end", ({ shape }: { shape: unknown }) => {
      ended(shape);
      changesWhenEnded.push(changed.mock.calls.length === 1);
    });

    additions.add(after(source), ADD_TAG, [ ADD_TAG ]);
    commandStack.undo();

    expect(ended).toHaveBeenCalledExactlyOnceWith(added);
    expect(changesWhenEnded).toEqual([ true ]);
    expect(commandStack.canUndo()).toBe(false);
  });

  it("inserts the step in the middle of the flow's longest piece", () => {
    const { additions, modeling, spaceTool } = createAdditions();
    const place = into(drawn("Task"), drawn("Task"),
      { waypoints: [ { x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 400 }, { x: 80, y: 400 } ] });

    additions.add(place, ADD_TAG, [ ADD_TAG ]);

    expect(spaceTool.makeSpace).not.toHaveBeenCalled();
    expect(modeling.createShape).toHaveBeenCalledWith(expect.objectContaining(SHAPE_SIZE), { x: 40, y: 200 },
      (place as { into: object }).into);
  });

  it.each([
    [ "right", { x: 50, y: 0 }, "x", 150, "e", { x: 150, y: 0 } ],
    [ "down", { x: 0, y: 50 }, "y", 130, "s", { x: 0, y: 130 } ],
  ])("moves what lies beyond a short flow %s to make room", (_way, end, axis, distance, direction, delta) => {
    const { additions, spaceTool } = createAdditions();
    const child = { children: [] };
    const parent = { children: [ child ] };
    const place = into(drawn("Task"), drawn("Task"), { parent, waypoints: [ { x: 0, y: 0 }, end ] });

    additions.add(place, ADD_TAG, [ ADD_TAG ]);

    expect(spaceTool.calculateAdjustments).toHaveBeenCalledWith([ parent, child ], axis, distance, 25);
    expect(spaceTool.makeSpace).toHaveBeenCalledWith([ "moved" ], [], delta, direction, 25);
  });

  // A task 200 wide with its bottom edge at y 180, the events on it centred on that edge
  const task = (...centres: number[]) => drawn("Task", {
    x: 100, y: 100, width: 200, height: 80,
    attachers: centres.map(x => ({ x: x - 18, y: 162, width: 36, height: 36 })),
  });

  it.each([
    [ "at the right of a task with no events", task(), 280 ],
    [ "beside the events already there", task(280, 240), 200 ],
    [ "past an event on the top edge", { ...task(), attachers: [ { x: 262, y: 82, width: 36, height: 36 } ] }, 280 ],
    [ "at the right when the bottom edge is full", task(280, 240, 200, 160), 280 ],
  ])("attaches the event %s", (_where, host, x) => {
    const { additions, modeling } = createAdditions();

    additions.add(on(host), DEADLINE, [ DEADLINE ]);

    expect(modeling.createShape).toHaveBeenCalledWith(expect.objectContaining({ type: "bpmn:BoundaryEvent" }),
      { x, y: 180 }, host, { attach: true });
  });
});
