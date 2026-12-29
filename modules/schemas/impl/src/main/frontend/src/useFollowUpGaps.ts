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

import type { SerializedNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";

// A schema version a gap names: its path, its schema's title and its own label
interface NamedVersion {
  path: string;
  title: string;
  version: string;
}

// A part of the follow-up that starts empty
interface EmptyPart {
  path: string;
  // Its text in quotes, or else where it is in its version
  name: string;
  // Whether linking the follow-ups again would link it to a matching part
  linkable: boolean;
}

// What a follow-up of a submission on `original` leaves empty, though it starts from other versions of that schema
export interface FollowUpGap {
  followUp: NamedVersion;
  original: NamedVersion;
  parts: EmptyPart[];
}

const readGaps = (answer: SerializedNode) => answer.gaps as FollowUpGap[];

// What starts empty in follow-ups of submissions on a schema version, and in follow-ups filed on it
export function useFollowUpGaps(path: string) {
  const { value: gaps = [], loadError, reload } = useNode(path, "followUpGaps", readGaps);
  return { gaps, loadError, reload };
}
