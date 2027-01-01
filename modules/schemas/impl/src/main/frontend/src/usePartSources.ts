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

import { createContext, useContext } from "react";

import type { SerializedNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";

import { NO_SOURCES, type VersionSources } from "./partSourcesModel";

const readSources = ({ originals, parts }: SerializedNode) => ({ originals, parts }) as VersionSources;

// What the parts of a schema version start from, and could start from
export function usePartSources(path: string) {
  const { value: sources = NO_SOURCES, loadError, reload } = useNode(path, "partSources", readSources);
  return { sources, loadError, reload };
}

// The same, for the cards of the version's parts
export const PartSourcesContext = createContext<VersionSources>(NO_SOURCES);

export const useVersionSources = (): VersionSources => useContext(PartSourcesContext);
