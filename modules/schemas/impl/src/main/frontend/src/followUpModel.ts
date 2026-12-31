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

import { isTagged, pathOf, textOf, titleOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";

import { versionsOf } from "./schemaModel";

// The follow-ups a schema offers, read from its JSON serialization. No React, no fetch.

const FOLLOW_UP_TYPE = "/LinkTypes/followUp";

// A kind of follow-up a schema offers
export interface FollowUpOffer {
  // What it is called, such as "Amendment"
  kind: string;
  schemaPath: string;
}

// What a schema offers, by name. A link without a label, or whose target the user may not see, offers nothing.
export function followUpsOf(schema: SerializedNode): FollowUpOffer[] {
  const links = schema["link:links"];
  return (Array.isArray(links) ? links as SerializedNode[] : [])
    .filter(link => link.type === FOLLOW_UP_TYPE)
    .flatMap(link => {
      const kind = textOf(link, "label");
      const schemaPath = textOf(link, "reference");
      return kind && schemaPath ? [ { kind, schemaPath } ] : [];
    })
    .sort((one, other) => one.kind.localeCompare(other.kind));
}

// Whether a schema already offers a follow-up of this name, whatever its case, as the server compares them
export const isOffered = (schema: SerializedNode, kind: string): boolean =>
  followUpsOf(schema).some(offer => offer.kind.toLowerCase() === kind.trim().toLowerCase());

// Why no follow-up can be started on a schema now, or undefined when one can
export function whyNoneCanStart(schema: SerializedNode): string | undefined {
  if (isTagged(schema, "retired")) {
    return "No follow-up can be started on it while it is retired.";
  }
  return versionsOf(schema).some(version => isTagged(version, "active")) ? undefined
    : "No follow-up can be started on it until it has an active version.";
}

// The schemas a follow-up of this one may be filed on, by title: the others that are not retired
export const followUpSchemasFor = (schema: SerializedNode, schemas: SerializedNode[]): SerializedNode[] => schemas
  .filter(other => pathOf(other) !== pathOf(schema) && !isTagged(other, "retired"))
  .sort((one, other) => titleOf(one).localeCompare(titleOf(other)));
