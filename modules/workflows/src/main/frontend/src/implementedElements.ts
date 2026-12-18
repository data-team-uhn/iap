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
// vocabulary gives a meaning, plus text annotations. Steps are added from the context pad, through the step picker.

import * as ReplaceOptions from "bpmn-js/lib/features/replace/ReplaceOptions";

import { PICK_STEP_EVENT, stepsFor } from "./stepAdditions";
import { isImplemented } from "./workflowTypes";

import type { ReplaceTarget } from "./panelEdits";
import type { PickStepRequest, StepPlace } from "./stepAdditions";
import type { FlowNodeType } from "./workflowTypes";
import type { ReplaceOption } from "bpmn-js/lib/features/replace/ReplaceOptions";
import type { Connection, Shape } from "bpmn-js/lib/model/Types";
import type EventBus from "diagram-js/lib/core/EventBus";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type { ContextPadEntries, ContextPadEntry } from "diagram-js/lib/features/context-pad/ContextPadProvider";
import type Palette from "diagram-js/lib/features/palette/Palette";
import type { PaletteEntries } from "diagram-js/lib/features/palette/PaletteProvider";
import type PopupMenu from "diagram-js/lib/features/popup-menu/PopupMenu";
import type { PopupMenuEntries } from "diagram-js/lib/features/popup-menu/PopupMenuProvider";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element } from "diagram-js/lib/model/Types";

type Added = Pick<ReplaceTarget, "type" | "eventDefinitionType">;

// What each palette entry that is kept adds, by the entry's id. Any other step is added from the one before it.
const KEPT_PALETTE_ENTRIES: Record<string, Added | undefined> = {
  "hand-tool": undefined,
  "lasso-tool": undefined,
  "global-connect-tool": undefined,
  "tool-separator": undefined,
  "create.start-event": { type: "bpmn:StartEvent" },
};

const TEXT_ANNOTATION_ENTRY = "append.text-annotation";

const PLUS_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5">'
  + '<path d="M12 4v16M4 12h16"/></svg>';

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

// Where a step can be added from the element's context pad. bpmn-js offers to append steps only to an element a flow
// can leave. A compensation activity is no step.
function placeBeside(element: Element, entries: ContextPadEntries): StepPlace | undefined {
  if ((element as Shape).type === "bpmn:SequenceFlow") {
    return { into: element as Connection };
  }
  const appends = Object.keys(entries).some(id => id.startsWith("append.")
    && id !== TEXT_ANNOTATION_ENTRY && id !== "append.compensation-activity");
  return appends ? { after: element as Shape } : undefined;
}

// Runs after bpmn-js's own providers, so it sees and filters their entries.
const PRIORITY = 500;

// The vocabulary arrives after the modeler is built. Until then nothing that adds an element is offered.
export class ImplementedElements {
  static $inject = [ "palette", "contextPad", "popupMenu", "selection", "eventBus" ];

  private types: readonly FlowNodeType[] = [];

  private readonly palette: Palette;

  private readonly contextPad: ContextPad;

  private readonly selection: Selection;

  private readonly eventBus: EventBus;

  constructor(
    palette: Palette,
    contextPad: ContextPad,
    popupMenu: PopupMenu,
    selection: Selection,
    eventBus: EventBus
  ) {
    this.palette = palette;
    this.contextPad = contextPad;
    this.selection = selection;
    this.eventBus = eventBus;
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

  getPaletteEntries() {
    return (entries: PaletteEntries) => keep(entries, id => {
      const added = KEPT_PALETTE_ENTRIES[id];
      return id in KEPT_PALETTE_ENTRIES && (added === undefined || isImplemented(added, this.types));
    });
  }

  // One entry opens the step picker in place of those bpmn-js offers for appending each kind of step.
  getContextPadEntries(element: Element) {
    return (entries: ContextPadEntries): ContextPadEntries => {
      const place = placeBeside(element, entries);
      return {
        ...place !== undefined && stepsFor(place, this.types).length > 0 && { "pick-step": this.pickStepEntry(place) },
        ...keep(entries, id => !id.startsWith("append.") || id === TEXT_ANNOTATION_ENTRY),
      };
    };
  }

  private pickStepEntry(place: StepPlace): ContextPadEntry {
    return {
      group: "model",
      title: "after" in place ? "Append step" : "Insert step",
      html: `<div class="entry">${PLUS_ICON}</div>`,
      action: {
        click: (event: Event) => {
          const anchor = (event.target as globalThis.Element).getBoundingClientRect();
          this.eventBus.fire(PICK_STEP_EVENT, { place, anchor } satisfies PickStepRequest);
        },
      },
    };
  }

  getPopupMenuEntries() {
    return (entries: PopupMenuEntries) => keep(entries, id => {
      const replaced = REPLACED_BY_ENTRY.get(id);
      return replaced === undefined ? id !== CONDITIONAL_FLOW : isImplemented(replaced, this.types);
    });
  }
}

const implementedElementsModule = {
  __init__: [ "implementedElements" ],
  implementedElements: [ "type", ImplementedElements ],
};

export default implementedElementsModule;
