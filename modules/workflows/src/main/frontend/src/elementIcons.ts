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

// The bpmn-js font icon for each kind of workflow element, the one its own menus show.

import { localName } from "./moddle";

import type { FlowNodeType } from "./workflowTypes";

const ICON_BY_ELEMENT: Partial<Record<string, string>> = {
  task: "task",
  userTask: "user-task",
  serviceTask: "service-task",
  scriptTask: "script-task",
  sendTask: "send-task",
  receiveTask: "receive-task",
  manualTask: "manual-task",
  businessRuleTask: "business-rule-task",
  callActivity: "call-activity",
  subProcess: "subprocess-expanded",
  exclusiveGateway: "gateway-xor",
  parallelGateway: "gateway-parallel",
  inclusiveGateway: "gateway-or",
  eventBasedGateway: "gateway-eventbased",
  complexGateway: "gateway-complex",
};

// The start of an event's icon name, without an event definition and with one.
const ICON_BY_EVENT: Partial<Record<string, { plain: string; defined: string }>> = {
  startEvent: { plain: "start-event-none", defined: "start-event" },
  endEvent: { plain: "end-event-none", defined: "end-event" },
  intermediateCatchEvent: { plain: "intermediate-event-none", defined: "intermediate-event-catch" },
  intermediateThrowEvent: { plain: "intermediate-event-none", defined: "intermediate-event-throw" },
  boundaryEvent: { plain: "intermediate-event-none", defined: "intermediate-event-catch" },
};

const EVENT_DEFINITION = "EventDefinition";

// The event definition as icon names spell it, such as `timer` for `bpmn:timerEventDefinition`. Empty for none.
function definitionOf(type: FlowNodeType): string {
  const child = localName(type.xmlChildElement ?? "");
  const definition = child.endsWith(EVENT_DEFINITION) ? child.slice(0, -EVENT_DEFINITION.length) : "";
  return definition === "conditional" ? "condition" : definition;
}

// The CSS class of the entry's icon, such as `bpmn-icon-start-event-timer`. An element with no icon of its own gets
// the plain task's.
export function iconClassOf(type: FlowNodeType): string {
  const element = localName(type.xmlElement);
  const event = ICON_BY_EVENT[element];
  if (event === undefined) {
    return `bpmn-icon-${ICON_BY_ELEMENT[element] ?? "task"}`;
  }
  const definition = definitionOf(type);
  return `bpmn-icon-${definition === "" ? event.plain : `${event.defined}-${definition}`}`;
}
