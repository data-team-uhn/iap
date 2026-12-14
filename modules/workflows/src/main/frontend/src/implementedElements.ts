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

// The modeler's palette, context pad and replace menu, cut down to the elements a workflow can use: those the
// vocabulary gives a meaning, plus text annotations.

import * as ReplaceOptions from "bpmn-js/lib/features/replace/ReplaceOptions";

import { isImplemented } from "./workflowTypes";

import type { ReplaceTarget } from "./panelEdits";
import type { FlowNodeType } from "./workflowTypes";
import type { ReplaceOption } from "bpmn-js/lib/features/replace/ReplaceOptions";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type { ContextPadEntries } from "diagram-js/lib/features/context-pad/ContextPadProvider";
import type Palette from "diagram-js/lib/features/palette/Palette";
import type { PaletteEntries } from "diagram-js/lib/features/palette/PaletteProvider";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type { PopupMenuEntries } from "diagram-js/lib/features/popup-menu/PopupMenuProvider";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element } from "diagram-js/lib/model/Types";

type Added = Pick<ReplaceTarget, "type" | "eventDefinitionType">;

const catchEvent = (definition: string): Added =>
  ({ type: "bpmn:IntermediateCatchEvent", eventDefinitionType: `bpmn:${definition}EventDefinition` });

// What each palette and context pad entry that adds an element adds, by the entry's id. An entry that adds an
// element and is not listed here is dropped.
const ADDED_BY_ENTRY: Record<string, Added> = {
  "create.start-event": { type: "bpmn:StartEvent" },
  "create.intermediate-event": { type: "bpmn:IntermediateThrowEvent" },
  "create.end-event": { type: "bpmn:EndEvent" },
  "create.exclusive-gateway": { type: "bpmn:ExclusiveGateway" },
  "create.task": { type: "bpmn:Task" },
  "create.data-object": { type: "bpmn:DataObjectReference" },
  "create.data-store": { type: "bpmn:DataStoreReference" },
  "create.subprocess-expanded": { type: "bpmn:SubProcess" },
  "create.participant-expanded": { type: "bpmn:Participant" },
  "create.group": { type: "bpmn:Group" },
  "append.end-event": { type: "bpmn:EndEvent" },
  "append.gateway": { type: "bpmn:ExclusiveGateway" },
  "append.append-task": { type: "bpmn:Task" },
  "append.intermediate-event": { type: "bpmn:IntermediateThrowEvent" },
  "append.receive-task": { type: "bpmn:ReceiveTask" },
  "append.message-intermediate-event": catchEvent("Message"),
  "append.timer-intermediate-event": catchEvent("Timer"),
  "append.condition-intermediate-event": catchEvent("Conditional"),
  "append.signal-intermediate-event": catchEvent("Signal"),
  "append.text-annotation": { type: "bpmn:TextAnnotation" },
};

const addsAnElement = (id: string): boolean => id.startsWith("create.") || id.startsWith("append.");

// What each replace menu entry turns an element into, by the entry's id.
const REPLACED_BY_ENTRY = new Map<string, Added>(Object.values(ReplaceOptions)
  .filter((options): options is ReplaceOption[] => Array.isArray(options))
  .flat()
  .flatMap(option => option.target === undefined ? [] : [ [ option.actionName, option.target ] as const ]));

// This entry adds a BPMN `conditionExpression`. The server refuses one.
const CONDITIONAL_FLOW = "replace-with-conditional-flow";

function keep<Entry>(entries: Record<string, Entry>, kept: (id: string) => boolean): Record<string, Entry> {
  return Object.fromEntries(Object.entries(entries).filter(([ id ]) => kept(id)));
}

// Runs after bpmn-js's own providers, so it sees and filters their entries.
const PRIORITY = 500;

// The vocabulary arrives after the modeler is built. Until then nothing that adds an element is offered.
export class ImplementedElements {
  static $inject = [ "palette", "contextPad", "popupMenu", "selection" ];

  private types: readonly FlowNodeType[] = [];

  private readonly palette: Palette;

  private readonly contextPad: ContextPad;

  private readonly selection: Selection;

  constructor(palette: Palette, contextPad: ContextPad, popupMenu: PopupMenu, selection: Selection) {
    this.palette = palette;
    this.contextPad = contextPad;
    this.selection = selection;
    palette.registerProvider(PRIORITY, this);
    contextPad.registerProvider(PRIORITY, this);
    popupMenu.registerProvider("bpmn-replace", PRIORITY, this);
  }

  setTypes(types: readonly FlowNodeType[]) {
    this.types = types;
    // Palette has no public way to ask its providers again
    (this.palette as unknown as { _rebuild: () => void })._rebuild();
    if (this.contextPad.isOpen()) {
      const selected = this.selection.get() as Element[];
      this.contextPad.open(selected.length === 1 ? selected[0] : selected, true);
    }
  }

  private allowed(added: Added | undefined): boolean {
    return added !== undefined && (added.type === "bpmn:TextAnnotation" || isImplemented(added, this.types));
  }

  private keepsEntry = (id: string): boolean => !addsAnElement(id) || this.allowed(ADDED_BY_ENTRY[id]);

  getPaletteEntries() {
    return (entries: PaletteEntries) => keep(entries, this.keepsEntry);
  }

  getContextPadEntries() {
    return (entries: ContextPadEntries) => keep(entries, this.keepsEntry);
  }

  getPopupMenuEntries() {
    return (entries: PopupMenuEntries) => keep(entries, id => {
      const replaced = REPLACED_BY_ENTRY.get(id);
      return replaced === undefined ? id !== CONDITIONAL_FLOW : this.allowed(replaced);
    });
  }
}

const implementedElementsModule = {
  __init__: [ "implementedElements" ],
  implementedElements: [ "type", ImplementedElements ],
};

export default implementedElementsModule;
