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

// Adds a step to the diagram after another one, into a sequence flow or onto a task's border, as one step to undo.

import { entryEdits } from "./elementEdits";
import { bpmnChildren, businessObjectOf, elementName, localName } from "./moddle";
import { PANEL_EDITS_COMMAND } from "./panelEdits";
import { isReachable, replaceTargetOf } from "./workflowTypes";

import type { Moddle, ModdleElement } from "./moddle";
import type { PanelEditsContext } from "./panelEdits";
import type { FlowNodeType } from "./workflowTypes";
import type BaseViewer from "bpmn-js/lib/BaseViewer";
import type ElementFactory from "bpmn-js/lib/features/modeling/ElementFactory";
import type Modeling from "bpmn-js/lib/features/modeling/Modeling";
import type { Connection, Element, Shape } from "bpmn-js/lib/model/Types";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type EventBus from "diagram-js/lib/core/EventBus";
import type SpaceTool from "diagram-js/lib/features/space-tool/SpaceTool";
import type { Point } from "diagram-js/lib/util/Types";

export const ADD_STEP_COMMAND = "iap.step.add";

// Where a step is added: after another step, between the two a sequence flow joins, or on a task's border as a
// boundary event.
export type StepPlace = { after: Shape } | { into: Connection } | { on: Shape };

// Fired to ask the user which step to add there.
export const PICK_STEP_EVENT = "iap.step.pick";

// The ids of the context pad entries that fire it
export const PICK_STEP_ENTRY = "pick-step";
export const ATTACH_EVENT_ENTRY = "attach-event";

export interface PickStepRequest {
  place: StepPlace;
  // Where the entry clicked was. The pad redraws its entries, so the entry itself may be gone.
  anchor: DOMRect;
}

function sourceOf(place: StepPlace): Element {
  if ("into" in place) {
    return place.into.source as Element;
  }
  return "after" in place ? place.after : place.on;
}

const isBoundaryEvent = (type: FlowNodeType): boolean => localName(type.xmlElement) === "boundaryEvent";

// A start event has nothing before it, and a boundary event is attached to a task
const NEVER_ADDED = [ "startEvent", "boundaryEvent", "sequenceFlow" ];

const AWAITED_EVENTS = [ "message", "timer", "conditional", "signal" ].map(kind => `${kind}EventDefinition`);

// Whether an element waits for something to happen, the only kind that can follow an event-based gateway.
const isWait = (name: string, children: readonly string[]): boolean => name === "receiveTask"
  || (name === "intermediateCatchEvent" && children.some(child => AWAITED_EVENTS.includes(child)));

const isEventBased = (name: string): boolean => name === "eventBasedGateway";

// The entries that can be added there.
export function stepsFor(place: StepPlace, types: readonly FlowNodeType[]): FlowNodeType[] {
  if ("on" in place) {
    return types.filter(type => isBoundaryEvent(type) && isReachable(type, types));
  }
  const followsEventBased = isEventBased(elementName(businessObjectOf(sourceOf(place))));
  const next = "into" in place ? businessObjectOf(place.into.target as Element) : undefined;
  const waitsNext = next === undefined || isWait(elementName(next), bpmnChildren(next).map(child => child.name));
  return types.filter(type => {
    const name = localName(type.xmlElement);
    // No flow leaves an end event, so one put into a flow would cut the steps after it off
    return !NEVER_ADDED.includes(name) && !(name === "endEvent" && next !== undefined)
      && (!followsEventBased || isWait(name, [ localName(type.xmlChildElement ?? "") ]))
      && (!isEventBased(name) || waitsNext)
      && isReachable(type, types);
  });
}

interface AddStepContext {
  place: StepPlace;
  entry: FlowNodeType;
  types: readonly FlowNodeType[];
  added?: Shape;
}

// The least distance left on either side of a step put into a flow.
const CLEARANCE = 50;

// How far apart the centres of two events on a task's border are kept, and the nearest the first comes to its corner.
const EVENT_SPACING = 40;
const EVENT_INSET = 20;

// The first place along the bottom of the task, from its right, that no other event sits on. With none free, the
// first place.
function freeSpotOn(task: Shape): Point {
  const y = task.y + task.height;
  const taken = task.attachers.filter(event => Math.abs(event.y + event.height / 2 - y) < EVENT_SPACING)
    .map(event => event.x + event.width / 2);
  const spots = Array.from({ length: Math.max(1, Math.floor((task.width - EVENT_INSET) / EVENT_SPACING)) },
    (_spot, index) => task.x + task.width - EVENT_INSET - index * EVENT_SPACING);
  const x = spots.find(spot => taken.every(centre => Math.abs(centre - spot) >= EVENT_SPACING)) ?? spots[0];
  return { x, y };
}

interface Segment {
  axis: "x" | "y";
  length: number;
  middle: Point;
}

// The longest straight piece of a flow, where a step fits best.
function longestSegment(waypoints: readonly Point[]): Segment {
  return waypoints.slice(1).map((end, index) => {
    const start = waypoints[index];
    const [ width, height ] = [ Math.abs(end.x - start.x), Math.abs(end.y - start.y) ];
    return {
      axis: width >= height ? "x" as const : "y" as const,
      length: Math.max(width, height),
      middle: { x: Math.round((start.x + end.x) / 2), y: Math.round((start.y + end.y) / 2) },
    };
  }).reduce((longest, segment) => segment.length > longest.length ? segment : longest);
}

// What diagram-js finds it has to move, and to widen, for room to be made.
interface Adjustments {
  movingShapes: Shape[];
  resizingShapes: Shape[];
}

const withChildren = (element: Element): Element[] =>
  [ element, ...((element.children ?? []) as Element[]).flatMap(withChildren) ];

// Each change is a command of its own. Run before the command itself, they share its place on the stack.
class AddStepHandler {
  static $inject = [ "modeling", "elementFactory", "eventBus", "spaceTool", "commandStack", "bpmnjs", "moddle" ];

  constructor(
    private readonly modeling: Modeling,
    private readonly elementFactory: ElementFactory,
    private readonly eventBus: EventBus,
    private readonly spaceTool: SpaceTool,
    private readonly commandStack: CommandStack,
    private readonly viewer: BaseViewer,
    private readonly moddle: Moddle
  ) {}

  preExecute(context: AddStepContext) {
    const { place, entry, types } = context;
    const shape = this.elementFactory.createShape({ ...replaceTargetOf(entry) });
    const added = this.addAt(place, shape);
    context.added = added;
    const edits = entryEdits({
      element: added,
      businessObject: businessObjectOf(added),
      definitions: this.viewer.getDefinitions() as ModdleElement,
      types,
      moddle: () => this.moddle,
    }, undefined, entry);
    this.commandStack.execute(PANEL_EDITS_COMMAND, { edits } satisfies PanelEditsContext);
  }

  private addAt(place: StepPlace, shape: Shape): Shape {
    if ("on" in place) {
      return this.modeling.createShape(shape, freeSpotOn(place.on), place.on, { attach: true });
    }
    return "after" in place ? this.append(place.after, shape) : this.insert(place.into, shape);
  }

  private append(source: Shape, shape: Shape): Shape {
    const position = this.eventBus.fire("autoPlace", { source, shape }) as Point;
    return this.modeling.appendShape(source, shape, position, source.parent as Shape);
  }

  // Given a flow as its parent, bpmn-js puts the shape beside the flow and splits the flow around it
  private insert(flow: Connection, shape: Shape): Shape {
    this.makeRoom(flow, shape);
    return this.modeling.createShape(shape, longestSegment(flow.waypoints).middle, flow as never);
  }

  // Moves what lies beyond the flow's middle along, when the flow is too short for the shape.
  private makeRoom(flow: Connection, shape: Shape) {
    const { axis, length, middle } = longestSegment(flow.waypoints);
    const missing = (axis === "x" ? shape.width : shape.height) + 2 * CLEARANCE - length;
    if (missing <= 0) {
      return;
    }
    const delta = { x: 0, y: 0, [axis]: missing };
    // Typed as a point, but read as the distance along the axis
    const distance = missing as unknown as Point;
    const { movingShapes, resizingShapes } = this.spaceTool.calculateAdjustments(
      withChildren(flow.parent as Element) as Shape[], axis, distance, middle[axis]) as Adjustments;
    this.spaceTool.makeSpace(movingShapes, resizingShapes, delta, axis === "x" ? "e" : "s", middle[axis]);
  }
}

export class StepAdditions {
  static $inject = [ "commandStack", "eventBus" ];

  constructor(private readonly commandStack: CommandStack, private readonly eventBus: EventBus) {
    commandStack.registerHandler(ADD_STEP_COMMAND, AddStepHandler);
  }

  // Adds the step the entry describes, then selects it and opens its name for typing.
  add(place: StepPlace, entry: FlowNodeType, types: readonly FlowNodeType[]) {
    const source = sourceOf(place);
    const context: AddStepContext = { place, entry, types };
    // Keeps a name still being typed on the canvas
    this.eventBus.fire("autoPlace.start", { source });
    this.commandStack.execute(ADD_STEP_COMMAND, context);
    this.eventBus.fire("autoPlace.end", { source, shape: context.added });
  }
}

const stepAdditionsModule = {
  __init__: [ "stepAdditions" ],
  stepAdditions: [ "type", StepAdditions ],
};

export default stepAdditionsModule;
