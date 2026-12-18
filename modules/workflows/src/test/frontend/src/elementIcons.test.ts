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

import { iconClassOf } from "@iap/workflows/elementIcons";

import { drawnEntry } from "./vocabulary.fixture";

const iconOf = (xmlElement: string, xmlChildElement?: string) =>
  iconClassOf(drawnEntry("Entry", xmlElement, [], { xmlChildElement }));

describe("iconClassOf", () => {
  it.each([
    [ "userTask", undefined, "bpmn-icon-user-task" ],
    [ "eventBasedGateway", undefined, "bpmn-icon-gateway-eventbased" ],
    [ "startEvent", undefined, "bpmn-icon-start-event-none" ],
    [ "startEvent", "bpmn:timerEventDefinition", "bpmn-icon-start-event-timer" ],
    [ "endEvent", "bpmn:terminateEventDefinition", "bpmn-icon-end-event-terminate" ],
    [ "intermediateThrowEvent", "bpmn:messageEventDefinition", "bpmn-icon-intermediate-event-throw-message" ],
    [ "boundaryEvent", "bpmn:errorEventDefinition", "bpmn-icon-intermediate-event-catch-error" ],
    [ "intermediateCatchEvent", "bpmn:conditionalEventDefinition", "bpmn-icon-intermediate-event-catch-condition" ],
  ])("draws %s with %s as %s", (element, child, icon) => {
    expect(iconOf(element, child)).toBe(icon);
  });

  it("draws an event whose required child is no event definition as a plain event", () => {
    expect(iconOf("startEvent", "bpmn:documentation")).toBe("bpmn-icon-start-event-none");
  });

  it("draws an element it has no icon for as a task", () => {
    expect(iconOf("transaction")).toBe("bpmn-icon-task");
  });
});
