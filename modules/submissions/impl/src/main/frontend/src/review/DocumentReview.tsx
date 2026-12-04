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

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import AddCommentOutlined from "@mui/icons-material/AddCommentOutlined";
import { Box, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import { createPortal } from "react-dom";

import type { Mark, TextAnchor } from "@iap/documents-pdf-viewer/marksModel";
import PdfViewer from "@iap/documents-pdf-viewer/PdfViewer";
import type { DocumentSearch } from "@iap/documents-pdf-viewer/pdfViewerModel";
import { getChangeInContext, type RevisionChange } from "@iap/documents-pdf-viewer/revisionDiffModel";
import ValueChange from "@iap/frontend-commons/diff/ValueChange";

import { toFileUrl } from "../submissionForm";
import { visibilityFields } from "./commentVisibility";
import Composer, { WRITTEN } from "./Composer";
import { noteWrites, type ReviewActions } from "./FormReview";
import { newHighlightId, useHighlights } from "./highlights";
import NoteCard, { ChangeHeading, DraftHeading, NoteActions, NoteHeading, NoteSummary } from "./NoteCard";
import { changesInPassage, kindInfo, markOf, notesAbout, type NoteKind, type ReviewData, type ReviewedDocument,
  type ReviewNote } from "./reviewData";
import { useCurrentUser } from "./useCurrentUser";


const DRAFT = "draft";
const isDraft = (mark: { id: string }) => mark.id === DRAFT;

// PRETOTYPE. A document, whole, with everything written about its passages marked on it: where the AI read
// answers, what its pre-review raised, the reviewers' issues and discussion, and the reviewer's own notes.
// Selecting a passage offers to write about it.
// What reviewers and the AI pre-review write, shown in brief when not selected, leading with its words
const BRIEF_KINDS = new Set<NoteKind>([ "aiIssue", "issue", "otherIssue", "comment" ]);

export default function DocumentReview({ document, data, shown, selected, onSelect, page, actions, questionLabel,
  search, onSearch, notesWidth, onNotesWidth, heading, onShowAnswer, notesSlot, stacked = false, listed = true, onClose,
  compareWith,
  hideChanges, onHideChanges, onChangeCount, writeSlot, embedded = false, downloadName }: {
  document: ReviewedDocument;
  // PRETOTYPE: an older version to show what changed since, and what each is called; whether the changes are left
  // unshown, only told to the notes whose passage they changed
  compareWith?: { url: string; label: string; current: string };
  hideChanges?: boolean;
  onHideChanges?: (hidden: boolean) => void;
  // PRETOTYPE: told how many changes the viewer shows, as they change
  onChangeCount?: (count: number) => void;
  data: ReviewData;
  shown: Set<NoteKind>;
  selected?: string;
  onSelect: (id: string | undefined) => void;
  page?: number;
  actions: ReviewActions;
  // The question an extracted answer answers, and the answer as its options call it
  questionLabel: (question: string | undefined, extracted: string | undefined) => {
    text: string;
    answer?: string;
    given?: string;
    form?: string;
  };
  // The submission search, which finds in the document instead of its own search field
  search: { query: string; step: number; previous: boolean };
  onSearch: (search: DocumentSearch) => void;
  // How wide the notes beside the document are, which the reader sizes
  notesWidth: number;
  onNotesWidth: (width: number) => void;
  // What heads the document's column, the title of the page it is on, beside its notes
  heading?: ReactNode;
  // Going from a passage to the answer in the form it backs or contradicts
  onShowAnswer: (note: ReviewNote) => void;
  // A column of the screen's own to list the notes in; null while another page's are listed there
  notesSlot?: HTMLElement | null;
  // PRETOTYPE: the notes shown one at a time above the document, as on a phone, however wide the page; or, not
  // listed, only marked on it
  stacked?: boolean;
  listed?: boolean;
  // PRETOTYPE: where the button writing about the document as a whole goes, as a title bar of the page's own, instead
  // of at the end of the line heading the document
  writeSlot?: HTMLElement | null;
  // PRETOTYPE: shown among other parts of one scrolling page, which reaching the document's ends scrolls on
  embedded?: boolean;
  // PRETOTYPE: offers to download the document, saved under this file name, as the submission package is
  downloadName?: string;
  onClose: () => void;
}) {
  const [ place, setPlace ] = useState<HTMLElement | null>(null);
  // A note being started: on the passage selected, or, PRETOTYPE, about the whole document
  const [ draft, setDraft ] = useState<TextAnchor | "document">();
  // The AI pre-review note being made into an issue, coloured as one meanwhile
  const [ adopting, setAdopting ] = useState<string>();
  // The reviewer's own note being changed, whose card then shows its editor
  const [ editing, setEditing ] = useState<string>();
  const notes = useMemo(() => notesAbout(data.notes, [ document.uuid, ...document.versions.map(one => one.uuid) ])
    .filter(note => (note.passage !== undefined || note.subjects.includes(document.uuid)) && shown.has(note.kind)),
  [ data.notes, document, shown ]);
  // PRETOTYPE: the reviewer's own highlights on this document, kept in their browser
  const me = useCurrentUser();
  const [ highlights, changeHighlights ] = useHighlights(me, document.uuid);
  const highlightIds = useMemo(() => new Set(highlights.map(one => one.id)), [ highlights ]);
  // PRETOTYPE: the highlight a draft was written from, taken away once the note is saved: the passage then
  // wears the note's own colour, not the marker's. The highlights as they are when it is saved, since the
  // marker still works while the draft is open.
  const draftedHighlight = useRef<string>(undefined);
  const latestHighlights = useRef(highlights);
  useEffect(() => {
    latestHighlights.current = highlights;
  }, [ highlights ]);
  const marks: Mark[] = useMemo(() => [
    ...notes.map(note => ({ id: note.id, kind: adopting === note.id ? kindInfo("issue").mark : markOf(note),
      quote: note.passage?.quote ?? "",
      page: note.passage?.page })),
    // PRETOTYPE: highlights are marked in the marker pen's own colour
    ...actions.unhighlighted ? [] : highlights.map(one => ({ id: one.id, kind: "highlighter" as const,
      anchor: one.anchor })),
    // About the whole document, a note has no passage, and is listed after those that have
    ...draft === "document" ? [ { id: DRAFT, kind: "draft" as const, quote: "" } ]
      : draft ? [ { id: DRAFT, kind: "draft" as const, anchor: draft } ] : [],
  ], [ notes, highlights, draft, adopting, actions.unhighlighted ]);

  const renderMarkDetails = useCallback((mark: Mark, selected: boolean) => {
    if (mark.id === DRAFT && draft) {
      return (
        <Box data-note={DRAFT} sx={{ px: 1.5, pb: 1 }}>
          <Composer
            kinds={actions.kinds ?? WRITTEN} initialKind="issue" about={[ data.partOf.get(document.uuid) ?? "" ]}
            onCancel={() => {
              draftedHighlight.current = undefined;
              setDraft(undefined);
              onSelect(undefined);
            }}
            onSave={async (kind, text, severity, topic, nature, citation, visibility) => {
              await actions.write({ kind, text, subjects: [ document.uuid ], ...draft === "document" ? {} : {
                source: document.version, quote: draft.quote, prefix: draft.before, suffix: draft.after,
                page: String(draft.start.page) }, ...severity ? { severity } : {}, ...topic ? { topic } : {},
              ...nature ? { nature } : {}, ...citation ? { citation } : {}, ...visibilityFields(visibility) });
              const from = draftedHighlight.current;
              if (from !== undefined) {
                draftedHighlight.current = undefined;
                changeHighlights(latestHighlights.current.filter(one => one.id !== from));
              }
              setDraft(undefined);
              onSelect(undefined);
            }}
          />
        </Box>
      );
    }
    const note = notes.find(one => one.id === mark.id);
    if (!note) {
      return null;
    }
    // Not selected, what a reviewer wrote shows by its own words, the passage cut to a line above them
    if (!selected && BRIEF_KINDS.has(note.kind)) {
      return <Box data-note={note.id}><NoteSummary note={note} headed /></Box>;
    }
    const asked = note.kind === "evidence" || note.kind === "contradiction"
      ? questionLabel(note.question, note.extracted) : undefined;
    return (
      <Box data-note={note.id} sx={{ px: 1.5, pb: 1 }}>
        <NoteCard
          note={note} answerLabel={asked?.answer} question={asked?.text} formAnswer={asked?.given} headed
          onShowAnswer={asked ? () => onShowAnswer(note) : undefined}
          askedAs={asked && { question: asked.text, form: asked.form }}
          {...noteWrites(note, actions)}
          adopting={adopting === note.id}
          onAdopting={on => setAdopting(on ? note.id : undefined)}
          editing={editing === note.id}
          onEditing={on => setEditing(on ? note.id : undefined)}
        />
      </Box>
    );
  }, [ notes, draft, actions, document, questionLabel, adopting, editing, data.partOf, onShowAnswer, onSelect,
    changeHighlights ]);

  // PRETOTYPE: as each question has, a button to write about the document as a whole, without a passage
  // PRETOTYPE: led by how to write about a passage, which nothing on the page otherwise says
  const writeButton = draft !== "document" && !actions.readOnly && (
    <Stack direction="row" sx={{ alignItems: "center" }}>
      <Typography variant="caption" sx={{ color: "text.secondary", textAlign: "end" }}>
        Select text to write about it, or
      </Typography>
      <Tooltip title="Write about this document">
        <IconButton size="small" aria-label={`Write about: ${document.title}`}
          onClick={() => {
            draftedHighlight.current = undefined;
            setDraft("document");
            onSelect(DRAFT);
          }}>
          <AddCommentOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );

  const condensed = useCallback((mark: Mark) => {
    const note = notes.find(one => one.id === mark.id);
    if (!note) {
      return undefined;
    }
    // Beside the document, which shows every passage, none is quoted; what the AI found shows what it read instead
    return BRIEF_KINDS.has(note.kind) || note.kind === "evidence" || note.kind === "contradiction"
      ? { quote: 0, details: 4 } : { quote: 0 };
  }, [ notes ]);

  // Each note headed by what it is, when and by whom; the draft as a new note, over the passage it is about
  const markHeading = useCallback((mark: Mark) => {
    if (mark.id === DRAFT) {
      return <DraftHeading />;
    }
    if (mark.kind === "added" || mark.kind === "removed") {
      return <ChangeHeading />;
    }
    const note = notes.find(one => one.id === mark.id);
    return note && <NoteHeading note={note} />;
  }, [ notes ]);
  // PRETOTYPE: a note written on an older version whose passage the latest no longer has shows how it changed, as the
  // comparison found it, or else says that it did
  // Once the viewer has compared the versions
  const [ changes, setChanges ] = useState<RevisionChange[]>();
  useEffect(() => {
    if (changes) {
      onChangeCount?.(changes.length);
    }
  }, [ changes, onChangeCount ]);
  const describeUnfound = useCallback((mark: Mark) => {
    const passage = notes.find(one => one.id === mark.id)?.passage;
    const source = passage?.source;
    if (!passage || !source || source === document.version || !document.versions.some(one => one.uuid === source)) {
      return undefined;
    }
    const found = changesInPassage(passage.quote, changes ?? []);
    if (found.length === 0) {
      return "its passage changed since it was sent back";
    }
    return (
      <>
        Changed since it was sent back
        {found.map(change => {
          const { before, removed, added, after } = getChangeInContext(change);
          return (
            <Typography key={change.id} variant="body2" component="span" sx={{ display: "block", color: "text.primary" }}>
              {before}{before && " "}
              <ValueChange inline before={removed || undefined} after={added || undefined} />
              {after && " "}{after}
            </Typography>
          );
        })}
      </>
    );
  }, [ notes, document, changes ]);
  // PRETOTYPE: highlights are only marked on the document, never listed beside it with the notes
  const isListed = useCallback((mark: Mark) => (listed ? !highlightIds.has(mark.id) : isDraft(mark)),
    [ listed, highlightIds ]);
  // At the end of the heading, changing or removing the reviewer's own note; changing it selects it, to open it whole
  const markHeadingActions = useCallback((mark: Mark) => {
    const note = notes.find(one => one.id === mark.id);
    return note && editing !== note.id && !actions.readOnly && (
      <NoteActions
        note={note}
        onEdit={() => {
          setEditing(note.id);
          onSelect(note.id);
        }}
        onRemove={() => actions.write({ remove: note.id })}
      />
    );
  }, [ notes, editing, actions, onSelect ]);

  return (
    <>
      {writeSlot && writeButton && createPortal(writeButton, writeSlot)}
      {/* On a wide screen, the rest of the page's height, which matches the window's */}
      <Box ref={setPlace} sx={{ height: { xs: "75vh", md: "auto" }, flex: { md: 1 }, minHeight: { xs: 420, md: 0 } }} />
      <PdfViewer
        url={toFileUrl(document.url)}
        page={page}
        title={document.title}
        marks={marks}
        markName={{ one: "note", many: "notes" }}
        selectedMarkId={draft ? DRAFT : selected}
        onSelectMark={onSelect}
        onAnnotate={actions.readOnly ? undefined : anchor => {
          draftedHighlight.current = undefined;
          setDraft(anchor);
          onSelect(DRAFT);
        }}
        // PRETOTYPE: the marker pen: highlights made of the selection alone, written about or removed on a click
        highlighter={actions.readOnly || actions.unhighlighted ? undefined : {
          isHighlight: mark => highlightIds.has(mark.id),
          onHighlight: anchor => changeHighlights([ ...highlights, { id: newHighlightId(), anchor } ]),
          onWrite: id => {
            const highlight = highlights.find(one => one.id === id);
            if (highlight) {
              draftedHighlight.current = id;
              setDraft(highlight.anchor);
              onSelect(DRAFT);
            }
          },
          onRemove: id => {
            changeHighlights(highlights.filter(one => one.id !== id));
            onSelect(undefined);
          },
        }}
        renderMarkDetails={renderMarkDetails}
        container={place}
        condensedMarks={condensed}
        annotateLabel="Write about this"
        search={search}
        onSearch={onSearch}
        listWidth={notesWidth}
        onListWidth={onNotesWidth}
        markHeading={markHeading}
        markHeadingActions={markHeadingActions}
        lead={heading}
        leadEnd={writeSlot === undefined && writeButton}
        listContainer={stacked ? undefined : notesSlot} stackMarks={stacked}
        // PRETOTYPE: the notes not listed, a note being written still is, alone, where it is written
        marksListed={listed || draft !== undefined} listMark={isListed}
        describeUnfound={describeUnfound}
        onChanges={setChanges}
        hideChanges={hideChanges} onHideChanges={onHideChanges}
        compareWith={compareWith && { url: toFileUrl(compareWith.url), label: compareWith.label }}
        label={compareWith?.current}
        plain
        embedded={embedded}
        downloadName={downloadName}
        onClose={onClose}
      />
    </>
  );
}
