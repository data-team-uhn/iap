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

import { createContext } from "react";

// PRETOTYPE. Who a reviewer's comment is for: only them, their reviewer group, the reviewers or groups they pick, or
// every reviewer of the submission. Only the pages keep to it for now; a real version needs access rules on each
// comment. The study team never reads comments: what is for them is an issue.

export const VISIBILITY_LEVELS = [ "private", "group", "people", "reviewers" ] as const;
export type VisibilityLevel = typeof VISIBILITY_LEVELS[number];

export interface Visibility {
  level: VisibilityLevel;
  // The reviewers and groups picked, by principal name
  audience: string[];
}

export const PRIVATE: Visibility = { level: "private", audience: [] };

export const isVisibilityLevel = (value: unknown): value is VisibilityLevel =>
  (VISIBILITY_LEVELS as readonly unknown[]).includes(value);

// Who can be picked to read a comment, and the writer's own group: the reviewer groups of the submission, and the
// reviewers known on it, by principal name with what to call them
export interface CommentAudience {
  myGroup?: { name: string; label: string };
  groups: { name: string; label: string }[];
  people: { name: string; label: string }[];
}

export const CommentAudiences = createContext<CommentAudience>({ groups: [], people: [] });

// Whether a reader sees a comment: its writer always; else as its visibility says, of the group it was written for,
// by principal name, and the reader's groups
export function canSee(comment: { author: string; visibility?: Visibility; group?: string }, me: string,
  myGroups: string[]): boolean {
  const visibility = comment.visibility ?? PRIVATE;
  if (comment.author === me || visibility.level === "reviewers") {
    return true;
  }
  if (visibility.level === "group") {
    return comment.group !== undefined && myGroups.includes(comment.group);
  }
  if (visibility.level === "people") {
    return visibility.audience.some(one => one === me || myGroups.includes(one));
  }
  return false;
}

// What a comment says of who reads it, as its card shows it
export function visibilityLabel(visibility: Visibility, audience: CommentAudience, group?: string,
  mine = true): string {
  const name = (principal: string) => audience.groups.find(one => one.name === principal)?.label
    ?? audience.people.find(one => one.name === principal)?.label ?? principal;
  switch (visibility.level) {
    case "private":
      return mine ? "Only you" : "Private";
    case "group":
      return group ? name(group) : "Their group";
    case "people":
      return visibility.audience.map(name).join(", ") || "No one picked";
    case "reviewers":
      return "All reviewers";
  }
}

// What a comment's visibility is sent as, with its writing or its change
export function visibilityFields(visibility: Visibility | undefined): Record<string, string | string[]> {
  return visibility ? { visibility: visibility.level,
    ...visibility.level === "people" ? { audience: visibility.audience } : {} } : {};
}

// Read from a comment node: its visibility, private unless it says otherwise
export function visibilityOf(node: Record<string, unknown>): Visibility {
  const level = isVisibilityLevel(node.visibility) ? node.visibility : "private";
  const audience = Array.isArray(node.audience) ? node.audience.map(String)
    : typeof node.audience === "string" ? [ node.audience ] : [];
  return { level, audience: level === "people" ? audience : [] };
}

// Of the comments on a submission as its discussion holds them, those a reader may read: the shared ones, or their
// own private ones, the rest of what it holds kept
export function keepComments(discussion: Record<string, unknown> | undefined, me: string, myGroups: string[],
  which: "shared" | "private"): Record<string, unknown> | undefined {
  return discussion && Object.fromEntries(Object.entries(discussion).filter(([ , node ]) => {
    if (typeof node !== "object" || node === null || (node as Record<string, unknown>)["jcr:primaryType"]
      !== "sub:Comment") {
      return true;
    }
    const comment = node as Record<string, unknown>;
    const visibility = visibilityOf(comment);
    const author = typeof comment.author === "string" ? comment.author : "";
    return which === "private" ? visibility.level === "private" && author === me
      : visibility.level !== "private" && canSee({ author, visibility,
        group: typeof comment.group === "string" ? comment.group : undefined }, me, myGroups);
  }));
}
