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

import { getPassageCardStyle } from "@iap/documents-pdf-viewer/passageStyles";
import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";
import TagChip from "@iap/tags/TagChip";

import Composer from "./Composer";
import { CutShort, noteWrites, SelectableCard, type ReviewActions } from "./FormReview";
import { EmptyBox } from "./IssuesGrid";
import { type LibraryRow } from "./LibraryGrid";
import NoteCard, { NoteActions, NoteSummary } from "./NoteCard";
import PolicyCitation from "./PolicyCitation";
import { kindInfo, markOf, type Nature, type ReviewNote } from "./reviewData";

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

export function ReviewCards({ notes, actions, about, onShow, mismatched }: {
  notes: ReviewNote[];
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
  // What an AI-found mismatch says each side holds, for the issue made of it to say so
  mismatched?: (note: ReviewNote) => Mismatch | undefined;
}) {
  const [ selected, setSelected ] = useState<string>();
  const [ editing, setEditing ] = useState<string>();
  const [ adopting, setAdopting ] = useState<string>();
  return (
    <Stack component="ul" spacing={1} sx={{ listStyle: "none", m: 0, p: 0 }}>
      {notes.map(note => {
        const isSelected = selected === note.id;
        const said = about(note);
        const mismatch = note.kind === "contradiction" ? mismatched?.(note) : undefined;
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
                  <NoteCard note={note} headed {...noteWrites(note, actions)}
                    {...mismatch ? { askedAs: { question: mismatch.question }, formAnswer: mismatch.answer,
                      answerLabel: mismatch.protocol } : {}}
                    editing={editing === note.id} onEditing={on => setEditing(on ? note.id : undefined)}
                    adopting={adopting === note.id} onAdopting={on => setAdopting(on ? note.id : undefined)} />
                </Box>
              ) : (
                <CutShort lines={4} onOpen={() => setSelected(note.id)}>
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

// What the AI pre-review raised and is still open, then, on asking, what the reviewer settled
export function AiCards({ open, settled, actions, about, onShow, mismatched,
  empty = "Nothing the AI raised is still open" }: {
  open: ReviewNote[];
  mismatched?: (note: ReviewNote) => Mismatch | undefined;
  // What is said when there is nothing open, as when nothing matches a search
  empty?: string;
  settled: ReviewNote[];
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
}) {
  const [ withSettled, setWithSettled ] = useState(false);
  return (
    <Stack spacing={1}>
      {open.length > 0 ? <ReviewCards notes={open} actions={actions} about={about} onShow={onShow}
        mismatched={mismatched} />
        : <EmptyBox>{empty}</EmptyBox>}
      {withSettled && settled.length > 0 && (
        <ReviewCards notes={settled} actions={actions} about={about} onShow={onShow} />
      )}
      {settled.length > 0 && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {withSettled ? "Showing what you made into issues or dismissed. "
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
        <Box sx={theme => ({ ...getPassageCardStyle(theme, "draft"), px: 1.25, py: 1, outline: "2px solid",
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
      {issues.length > 0 ? <ReviewCards notes={issues} actions={actions} about={about} onShow={onShow} />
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
  const open = rows.filter(row => row.status === "open");
  const raised = rows.length - open.length;
  const shown = withRaised ? rows : open;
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
                    setRaising(undefined);
                  }}
                />
              </Box>
            ) : (
              <>
                <Box sx={{ mt: 0.5 }}>
                  {row.entry.nature === "required-change" && row.entry.severity
                    ? <TagChip tags={[ row.entry.severity ]} category="severity" />
                    : <TagChip tags={[ row.entry.nature ]} category="issue-kind" />}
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
                  ) : row.raisedAs && (
                    <Link component="button" variant="caption" onClick={() => onOpen(row.raisedAs ?? "")}>
                      {row.status === "mine" ? "Raised by you" : "Raised by the AI"}
                    </Link>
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
