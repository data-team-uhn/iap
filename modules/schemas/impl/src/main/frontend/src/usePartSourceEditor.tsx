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

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { pathOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { offers } from "@iap/frontend-commons/workflowEvents";

import PartSourceDialog from "./PartSourceDialog";
import { describeSources, sourceFieldsFor, sourcesOf } from "./partSourcesModel";
import { useMoveMode } from "./schemaMove";
import { useTreeEvent } from "./schemaTree";
import { useVersionSources } from "./usePartSources";

interface PartSourceEditor {
  // What the part starts from, a sentence for each schema, which its path tells apart
  lines: { original: string; text: string }[];
  // Opens the dialog that sets it. Absent when nothing can be set, and while a part of the tree is being moved.
  edit?: () => void;
  // The dialog, while it is open
  dialog: ReactNode;
}

// Says what a part starts from in a follow-up, and sets it with one `startFrom` event for each original changed.
// `card` is the part's card. It takes the keyboard focus when a change removes what opened the dialog, as setting the
// first source and clearing the last one do.
export function usePartSourceEditor(
  part: SerializedNode, what: string, card: RefObject<HTMLElement | null>,
): PartSourceEditor {
  const [ editing, setEditing ] = useState(false);
  const sources = useVersionSources();
  const { moving } = useMoveMode();
  const send = useTreeEvent();
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing && document.activeElement === document.body) {
      card.current?.focus();
    }
    wasEditing.current = editing;
  }, [ editing, card ]);

  const path = pathOf(part);
  const lines = sourcesOf(path, sources).map(source => ({ original: source.path, text: describeSources(source) }));
  const fields = sourceFieldsFor(path, sources);
  if (!offers(part, "startFrom") || fields.length === 0) {
    return { lines, dialog: null };
  }
  return {
    lines,
    edit: moving ? undefined : () => setEditing(true),
    dialog: editing && (
      <PartSourceDialog
        what={what}
        fields={fields}
        onSet={(original, source) => send(part, "startFrom", source ? { original, source } : { original })}
        onClose={() => setEditing(false)}
      />
    ),
  };
}
