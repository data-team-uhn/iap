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

import { withCurrent, type Choice } from "@iap/frontend-commons/inputs/choices";
import { listed } from "@iap/frontend-commons/words";

// What the parts of a follow-up's version start from, and what they could start from, as the server lists them. No
// React, no fetch.

// A part of an original's version. Its place is its path in the version, such as "form/arms".
interface PlacedPart {
  place: string;
  name: string;
}

// A schema whose parts can be picked from, since it offers the follow-up
interface Original {
  path: string;
  title: string;
  // The path of its active version
  version: string;
  parts: PlacedPart[];
}

// What a part starts from in one version of an original
interface SourceLink extends PlacedPart {
  // The version's label, such as "2.0"
  version: string;
  active: boolean;
  // Whether the two parts still take the same kind of answer
  carriesOver: boolean;
}

// What a part starts from in one schema, from its newest version to its oldest
export interface SchemaSources {
  path: string;
  title: string;
  links: SourceLink[];
}

interface PartSources {
  path: string;
  // The places it can start from, by the original's path
  choices: Record<string, string[]>;
  sources: SchemaSources[];
}

export interface VersionSources {
  originals: Original[];
  parts: PartSources[];
}

export const NO_SOURCES: VersionSources = { originals: [], parts: [] };

// What a part starts from in one schema, as its dialog edits it
export interface SourceField {
  // The path and title of the schema
  original: string;
  title: string;
  // Whether a part of the schema can be picked: it offers the follow-up, and has an active version
  pickable: boolean;
  choices: Choice[];
  // The value of the choice that stands now, or "" for starting from nothing
  current: string;
}

// The value of the choice that keeps what a part has links to now, where that is no part of a version to pick from
export const KEPT_CHOICE = "kept";

const activeLinkOf = (links: SourceLink[]): SourceLink | undefined => links.find(link => link.active);

const inVersion = ({ name, version }: SourceLink) => `“${name}” in version ${version}`;

// Says what a part starts from in a schema: the part of its active version, then those of the other versions that are
// elsewhere in theirs. It also says when the part has come to take another kind of answer.
export function describeSources({ title, links }: SchemaSources): string {
  const active = activeLinkOf(links);
  const others = listed(links.filter(link => link.place !== active?.place).map(inVersion));
  const source = active
    ? `“${active.name}” in ${title}${others && `, and from ${others}`}`
    : `${others} of ${title}`;
  const unfit = (active ? [ active ] : links).every(link => !link.carriesOver);
  return `Starts from ${source}${unfit ? ", but the two no longer take the same kind of answer" : ""}`;
}

// What a part starts from, by schema. Empty when it starts from nothing.
export const sourcesOf = (path: string, { parts }: VersionSources): SchemaSources[] =>
  parts.find(part => part.path === path)?.sources ?? [];

// The label of KEPT_CHOICE, and of a part picked before that cannot be picked any more
const keptLabel = ({ links }: SchemaSources): string => {
  const active = activeLinkOf(links);
  return listed((active ? [ active ] : links).map(inVersion));
};

// What can be set for a part in one schema. The choices keep what stands now, even where it cannot be picked again.
function sourceFieldFor({ path, title, version, parts }: Original, part: PartSources, pickable: boolean): SourceField {
  const places = new Set(part.choices[path]);
  const choices = parts
    .filter(({ place }) => places.has(place))
    .map(({ place, name }) => ({ value: `${version}/${place}`, label: `${name} (${place})` }));
  const source = part.sources.find(candidate => candidate.path === path);
  if (!source) {
    return { original: path, title, pickable, choices, current: "" };
  }
  const active = activeLinkOf(source.links);
  const current = pickable && active ? `${version}/${active.place}` : KEPT_CHOICE;
  return {
    original: path, title, pickable, current, choices: withCurrent(choices, current, () => keptLabel(source)),
  };
}

// What can be set for a part, in each schema with something for it, and in each it already starts from. Empty when
// there is nothing to set.
export function sourceFieldsFor(path: string, { originals, parts }: VersionSources): SourceField[] {
  const part = parts.find(candidate => candidate.path === path);
  if (!part) {
    return [];
  }
  const closed = part.sources
    .filter(source => originals.every(original => original.path !== source.path))
    .map(source => ({ path: source.path, title: source.title, version: "", parts: [] }));
  return [
    ...originals.map(original => sourceFieldFor(original, part, true)),
    ...closed.map(original => sourceFieldFor(original, part, false)),
  ].filter(field => field.choices.length > 0);
}
