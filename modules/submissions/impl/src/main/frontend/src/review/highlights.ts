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

// PRETOTYPE. A reviewer's highlights on a document, kept in their own browser: a real version would record
// them on the server, so that they follow the reviewer from one device to the next.

import { useCallback, useState } from "react";

import type { TextAnchor, TextPoint } from "@iap/documents-pdf-viewer/marksModel";

// A highlight: a passage marked with nothing written about it, anchored so it is found again.
export interface Highlight {
  id: string;
  anchor: TextAnchor;
}

function key(me: string, document: string): string {
  return `iap.review.highlights.${me}.${document}`;
}

function isPoint(value: unknown): value is TextPoint {
  const point = value as Partial<TextPoint> | null;
  return typeof point === "object" && point !== null
    && typeof point.page === "number" && typeof point.char === "number";
}

function isAnchor(value: unknown): value is TextAnchor {
  const anchor = value as Partial<TextAnchor> | null;
  return typeof anchor === "object" && anchor !== null
    && isPoint(anchor.start) && isPoint(anchor.end)
    && typeof anchor.quote === "string" && typeof anchor.before === "string" && typeof anchor.after === "string";
}

function isHighlight(value: unknown): value is Highlight {
  const highlight = value as Partial<Highlight> | null;
  return typeof highlight === "object" && highlight !== null
    && typeof highlight.id === "string" && isAnchor(highlight.anchor);
}

// The reviewer's highlights on a document, and a function to change them. They are loaded once the reviewer
// is known; until then there are none. A new reviewer or document is read during the render, as a stored
// setting is, so no render shows another's highlights.
export function useHighlights(
  me: string | undefined,
  document: string,
): [ Highlight[], (next: Highlight[]) => void ] {
  const of = me === undefined ? "" : `${me}.${document}`;
  const [ state, setState ] = useState<{ of: string; highlights: Highlight[] }>({ of: "", highlights: [] });
  let current = state;
  if (state.of !== of) {
    current = { of, highlights: me === undefined ? [] : loadHighlights(me, document) };
    setState(current);
  }
  const change = useCallback((next: Highlight[]) => {
    setState({ of, highlights: next });
    if (me !== undefined) {
      saveHighlights(me, document, next);
    }
  }, [ of, me, document ]);
  return [ current.highlights, change ];
}

// The reviewer's highlights on a document, or none when nothing is stored, the stored value does not parse,
// or the browser does not allow storage.
function loadHighlights(me: string, document: string): Highlight[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key(me, document)) ?? "[]");
    return Array.isArray(stored) ? stored.filter(isHighlight) : [];
  } catch {
    return [];
  }
}

function saveHighlights(me: string, document: string, highlights: Highlight[]): void {
  try {
    localStorage.setItem(key(me, document), JSON.stringify(highlights));
  } catch {
    // Storage is not allowed, so the highlights last as long as the page
  }
}

// An id of the highlights' own, so it never names a note.
export function newHighlightId(): string {
  return `highlight-${crypto.randomUUID()}`;
}

// The reviewer's marker over whole answers, each kept under its own key as the seen marks are, by the
// answer's uuid.
const ANSWER_PREFIX = "iap.review.answerHighlight.";

function loadHighlightedAnswers(prefix: string): ReadonlySet<string> {
  try {
    return new Set(Object.keys(localStorage)
      .filter(key => key.startsWith(prefix))
      .map(key => key.slice(prefix.length)));
  } catch {
    return new Set();
  }
}

// The answers the reviewer highlighted whole, and a function to highlight one or take its highlight away.
// There are none until the reviewer is known, and toggling does nothing.
export function useAnswerHighlights(me: string | undefined): {
  has: (answer: string) => boolean;
  toggle: (answer: string) => void;
} {
  const of = me === undefined ? "" : `${ANSWER_PREFIX}${me}.`;
  const [ state, setState ] = useState<{ of: string; highlighted: ReadonlySet<string> }>(
    { of: "", highlighted: new Set() });
  let current = state;
  if (state.of !== of) {
    current = { of, highlighted: of === "" ? new Set() : loadHighlightedAnswers(of) };
    setState(current);
  }
  const { highlighted } = current;
  const toggle = useCallback((answer: string) => {
    if (of === "") {
      return;
    }
    const next = new Set(highlighted);
    try {
      if (next.has(answer)) {
        next.delete(answer);
        localStorage.removeItem(of + answer);
      } else {
        next.add(answer);
        localStorage.setItem(of + answer, "true");
      }
    } catch {
      // Storage is not allowed, so the highlight lasts as long as the page
    }
    setState({ of, highlighted: next });
  }, [ of, highlighted ]);
  return { has: answer => highlighted.has(answer), toggle };
}
