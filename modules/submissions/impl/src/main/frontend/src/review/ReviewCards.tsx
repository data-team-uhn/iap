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

import { useState } from "react";

import AddOutlined from "@mui/icons-material/AddOutlined";
import LibraryBooksOutlined from "@mui/icons-material/LibraryBooksOutlined";
import { Box, Button, Link, Stack, Typography } from "@mui/material";

import { getHeadingBarStyle, PASSAGE_CARD } from "@iap/documents-pdf-viewer/passageStyles";
import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";

import Composer from "./Composer";
import { CutShort, noteWrites, SelectableCard, type ReviewActions } from "./FormReview";
import { EmptyBox } from "./IssuesGrid";
import { LibraryKind, type LibraryRow } from "./LibraryGrid";
import NoteCard, { NoteActions, NoteHeading, NoteSummary } from "./NoteCard";
import PolicyCitation from "./PolicyCitation";
import { isAnswered, kindInfo, markOf, severityShown, SEVERITIES, type Nature, type ReviewNote } from "./reviewData";

import type { Mismatch } from "./ReviewPanel";

// PRETOTYPE. The review beside the page, drawn as the notes are: each item a card headed by what it is, when and by
// whom, saying what it is about, cut short until chosen; chosen, it opens whole, with what can be done with it, and
// the page shows where it was raised.

const anchored = (note: ReviewNote) => note.subjects.length > 0 || Boolean(note.passage);

// Whether what an item says holds every word searched for, whatever their case
export function matches(query: string, ...said: (string | undefined)[]): boolean {
  const text = said.filter(Boolean).join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(word => text.includes(word));
}

// How a finding was settled on this visit, kept where it was: made into an issue, or dismissed
type SettledNow = "issue" | "dismissed";

export function ReviewCards({ notes, actions, about, onShow, mismatched, settledNow, onSettled, onShowIssue, onUndo,
  ...chosen }: {
  notes: ReviewNote[];
  // PRETOTYPE: the card open, and what opening or folding one does, for whoever shows it to choose
  selected?: string;
  onSelected?: (id: string | undefined) => void;
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
  // What an AI-found mismatch says each side holds, for the issue made of it to say so
  mismatched?: (note: ReviewNote) => Mismatch | undefined;
  // PRETOTYPE: the findings settled on this visit, shown where they were, greyed, saying how, with the issue made of
  // one to go to or a dismissal to take back; told when one is settled
  settledNow?: Map<string, SettledNow>;
  onSettled?: (note: ReviewNote, how: SettledNow) => void;
  onShowIssue?: (note: ReviewNote) => (() => void) | undefined;
  onUndo?: (note: ReviewNote) => void;
}) {
  const [ ownSelected, setOwnSelected ] = useState<string>();
  const selected = chosen.selected ?? ownSelected;
  const setSelected = chosen.onSelected ?? setOwnSelected;
  const [ editing, setEditing ] = useState<string>();
  const [ adopting, setAdopting ] = useState<string>();
  return (
    <Stack component="ul" spacing={1} sx={{ listStyle: "none", m: 0, p: 0 }}>
      {notes.map(note => {
        const isSelected = selected === note.id;
        const said = about(note);
        const mismatch = note.kind === "contradiction" ? mismatched?.(note) : undefined;
        const how = settledNow?.get(note.id);
        if (how) {
          const showIssue = how === "issue" ? onShowIssue?.(note) : undefined;
          return (
            <Box component="li" key={note.id} data-note={note.id}
              sx={{ ...PASSAGE_CARD, px: 1.5, py: 1, opacity: 0.75 }}>
              <Box sx={theme => getHeadingBarStyle(theme, markOf(note))}><NoteHeading note={note} /></Box>
              <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.25, ...getCutShortStyle(2) }}>
                {note.text}
              </Typography>
              <Typography variant="caption" component="div" sx={{ mt: 0.5, fontWeight: "fontWeightMedium" }}>
                {how === "issue" ? "Raised as an issue." : "Dismissed."}{" "}
                {how === "issue" ? showIssue && (
                  <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }} onClick={showIssue}>
                    Show it
                  </Link>
                ) : (
                  <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }}
                    onClick={() => void actions.write({ undismiss: note.id }).then(() => onUndo?.(note))}>
                    Undo
                  </Link>
                )}
              </Typography>
            </Box>
          );
        }
        const writes = noteWrites(note, actions);
        // Told once the finding is made into an issue or dismissed, to keep it in its place
        const make = "onMakeIssue" in writes ? writes.onMakeIssue : undefined;
        const dismiss = "onDismiss" in writes ? writes.onDismiss : undefined;
        const settling = {
          ...make ? { onMakeIssue: async (text: string, severity?: string, topic?: string, nature?: Nature,
            citation?: string) => {
            await make(text, severity, topic, nature, citation);
            onSettled?.(note, "issue");
          } } : {},
          ...dismiss ? { onDismiss: async () => {
            await dismiss();
            onSettled?.(note, "dismissed");
          } } : {},
        };
        return (
          <SelectableCard
            key={note.id} note={note} mark={adopting === note.id ? kindInfo("issue").mark : markOf(note)}
            selected={isSelected} label={`Select: ${note.text.slice(0, 60)}`}
            onSelect={() => {
              setSelected(isSelected ? undefined : note.id);
              if (!isSelected && anchored(note)) {
                onShow(note);
              }
            }}
            headingMore={said && (
              <Typography variant="caption" component="span" sx={{ color: "text.secondary", fontStyle: "italic",
                ...getCutShortStyle(1) }}>
                {said}
              </Typography>
            )}
            actions={editing !== note.id && !actions.readOnly && (
              <NoteActions note={note} onRemove={() => actions.write({ remove: note.id })}
                onEdit={() => {
                  setEditing(note.id);
                  setSelected(note.id);
                }} />
            )}
          >
            <Box data-note={note.id}>
              {isSelected ? (
                <Box sx={{ px: 1.5, py: 1 }}>
                  <NoteCard note={note} headed replyOpen {...writes} {...settling}
                    {...mismatch ? { askedAs: { question: mismatch.question }, formAnswer: mismatch.answer,
                      answerLabel: mismatch.protocol } : {}}
                    editing={editing === note.id} onEditing={on => setEditing(on ? note.id : undefined)}
                    adopting={adopting === note.id} onAdopting={on => setAdopting(on ? note.id : undefined)} />
                </Box>
              ) : (
                <CutShort lines={isAnswered(note) ? 9 : 4} onOpen={() => setSelected(note.id)}>
                  <NoteSummary note={note} headed />
                </CutShort>
              )}
            </Box>
          </SelectableCard>
        );
      })}
    </Stack>
  );
}

// The AI's findings as they are listed: the mismatches first, then the concerns, most serious first
const rankOf = (note: ReviewNote) => {
  const at = SEVERITIES.indexOf(severityShown(note) as typeof SEVERITIES[number]);
  return at < 0 ? SEVERITIES.length : at;
};
const inOrder = (notes: ReviewNote[]) => notes.toSorted((one, other) =>
  Number(other.kind === "contradiction") - Number(one.kind === "contradiction") || rankOf(one) - rankOf(other));

// What the AI pre-review raised and is still open, then, on asking, what the reviewer settled
export function AiCards({ open, settled, actions, about, onShow, mismatched, onShowIssue,
  empty = "Nothing the AI raised is still open" }: {
  open: ReviewNote[];
  mismatched?: (note: ReviewNote) => Mismatch | undefined;
  // PRETOTYPE: how to go to the issue made of a finding, once it is there
  onShowIssue?: (note: ReviewNote) => (() => void) | undefined;
  // What is said when there is nothing open, as when nothing matches a search
  empty?: string;
  settled: ReviewNote[];
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
}) {
  const [ withSettled, setWithSettled ] = useState(false);
  // PRETOTYPE: what was settled on this visit, as it was then, kept in its place until the list is left
  const [ recent, setRecent ] = useState(new Map<string, { note: ReviewNote; how: SettledNow }>());
  const kept = [ ...recent.values() ].filter(one => !open.some(note => note.id === one.note.id)).map(one => one.note);
  const listed = inOrder([ ...open, ...kept ]);
  const settledNow = new Map([ ...recent ].filter(([ id ]) => kept.some(note => note.id === id))
    .map(([ id, one ]) => [ id, one.how ] as const));
  return (
    <Stack spacing={1}>
      {listed.length > 0 ? (
        <ReviewCards notes={listed} actions={actions} about={about} onShow={onShow} mismatched={mismatched}
          settledNow={settledNow} onShowIssue={onShowIssue}
          onSettled={(note, how) => setRecent(current => new Map([ ...current, [ note.id, { note, how } ] ]))}
          onUndo={note => setRecent(current => new Map([ ...current ].filter(([ id ]) => id !== note.id)))} />
      ) : <EmptyBox>{empty}</EmptyBox>}
      {withSettled && settled.length > 0 && (
        <ReviewCards notes={settled.filter(note => !recent.has(note.id))} actions={actions} about={about}
          onShow={onShow} />
      )}
      {settled.length > 0 && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {withSettled ? "Showing what you raised as issues or dismissed. "
            : `${settled.length === 1 ? "1 settled concern" : `${settled.length} settled concerns`} hidden. `}
          <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }}
            onClick={() => setWithSettled(!withSettled)}>
            {withSettled ? "Hide" : "Show"}
          </Link>
        </Typography>
      )}
    </Stack>
  );
}

// The reviewer's issues, with a way to add one at the top, written where it is asked for as on the page
export function IssueCards({ issues, actions, about, onShow, defaultRisk, onAdd, empty = "No issues yet" }: {
  issues: ReviewNote[];
  empty?: string;
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
  defaultRisk?: string;
  onAdd: (text: string, severity?: string, topic?: string, nature?: Nature, citation?: string) => Promise<void>;
}) {
  const [ adding, setAdding ] = useState(false);
  return (
    <Stack spacing={1}>
      {!actions.readOnly && (adding ? (
        <Box sx={theme => ({ ...PASSAGE_CARD, px: 1.25, py: 1, outline: "2px solid",
          outlineColor: theme.palette.draft.main, outlineOffset: "-2px" })}>
          <Composer
            kinds={[ "issue" ]} initialTopic={defaultRisk} saveLabel="Add issue" onCancel={() => setAdding(false)}
            onSave={async (_kind, text, severity, topic, nature, citation) => {
              await onAdd(text, severity, topic, nature, citation);
              setAdding(false);
            }}
          />
        </Box>
      ) : (
        <Button size="small" variant="text" startIcon={<AddOutlined />} onClick={() => setAdding(true)}
          sx={{ alignSelf: "flex-start", ml: -0.5 }}>
          Add an issue
        </Button>
      ))}
      {/* PRETOTYPE: those the study team answered first, as what waits on the group */}
      {issues.length > 0 ? (
        <ReviewCards notes={[ ...issues.filter(isAnswered), ...issues.filter(one => !isAnswered(one)) ]}
          actions={actions} about={about} onShow={onShow} />
      )
        : !adding && <EmptyBox>{empty}</EmptyBox>}
    </Stack>
  );
}

// PRETOTYPE: the REB's issue library as cards: the board's standard wording, each under its risk, to raise as an issue
// as it is or reworded; those raised already, on asking, leading to what raised them
export function LibraryCards({ rows, onRaise, onOpen, empty = "Every standard question has been raised" }: {
  rows: LibraryRow[];
  empty?: string;
  onRaise: (row: LibraryRow, text: string, severity?: string, topic?: string, nature?: Nature, citation?: string)
  => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const [ withRaised, setWithRaised ] = useState(false);
  const [ raising, setRaising ] = useState<string>();
  // PRETOTYPE: what was raised on this visit stays in its place, saying so, until the list is left
  const [ recent, setRecent ] = useState(new Set<string>());
  const raised = rows.filter(row => row.status !== "open" && !recent.has(row.id)).length;
  const shown = withRaised ? rows : rows.filter(row => row.status === "open" || recent.has(row.id));
  return (
    <Stack spacing={1}>
      {shown.length === 0 && <EmptyBox>{empty}</EmptyBox>}
      <Stack component="ul" spacing={1} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {shown.map(row => (
          <Box component="li" key={row.id}
            sx={{ px: 1.5, py: 1, borderRadius: 1, border: 1, borderColor: "divider", bgcolor: "background.paper",
              ...row.status === "open" ? {} : { opacity: 0.7 } }}>
            <Typography variant="caption" component="div" sx={{ color: "primary.main" }}>
              <LibraryBooksOutlined sx={{ fontSize: "0.9rem", verticalAlign: "-0.15em", mr: 0.5 }} />
              <Box component="span" sx={{ fontWeight: "fontWeightBold" }}>Standard question</Box>
              <Box component="span" sx={{ color: "text.secondary" }}>{" · "}{row.risk}</Box>
            </Typography>
            {raising === row.id ? (
              <Box sx={{ mt: 1 }}>
                <Composer
                  kinds={[ "issue" ]} initialText={row.entry.text} initialNature={row.entry.nature}
                  initialSeverity={row.entry.severity} initialTopic={row.riskPath} initialCitation={row.entry.citation}
                  saveLabel="Add issue" onCancel={() => setRaising(undefined)}
                  onSave={async (_kind, text, severity, topic, nature, citation) => {
                    await onRaise(row, text, severity, topic, nature, citation);
                    setRecent(current => new Set([ ...current, row.id ]));
                    setRaising(undefined);
                  }}
                />
              </Box>
            ) : (
              <>
                <Box sx={{ mt: 0.5 }}>
                  <LibraryKind entry={row.entry} />
                </Box>
                <Typography variant="body2" sx={{ mt: 0.5, ...getCutShortStyle(4) }}>{row.entry.text}</Typography>
                {row.entry.citation && (
                  <Typography variant="caption" component="div" sx={{ color: "text.secondary", mt: 0.25 }}>
                    Policy: <PolicyCitation citation={row.entry.citation} />
                  </Typography>
                )}
                <Stack direction="row" sx={{ gap: 1.5, mt: 0.5 }}>
                  {row.status === "open" ? (
                    <Link component="button" variant="caption" onClick={() => setRaising(row.id)}>
                      Raise as an issue
                    </Link>
                  ) : (
                    <Typography variant="caption" sx={{ fontWeight: "fontWeightMedium" }}>
                      {row.status === "mine" ? "Raised by you." : "Raised by the AI."}{" "}
                      {row.raisedAs && (
                        <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }}
                          onClick={() => onOpen(row.raisedAs ?? "")}>
                          Show it
                        </Link>
                      )}
                    </Typography>
                  )}
                </Stack>
              </>
            )}
          </Box>
        ))}
      </Stack>
      {raised > 0 && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {withRaised ? "Showing the questions raised already. "
            : `${raised === 1 ? "1 question raised already" : `${raised} questions raised already`} hidden. `}
          <Link component="button" variant="caption" sx={{ verticalAlign: "baseline" }}
            onClick={() => setWithRaised(!withRaised)}>
            {withRaised ? "Hide" : "Show"}
          </Link>
        </Typography>
      )}
    </Stack>
  );
}
