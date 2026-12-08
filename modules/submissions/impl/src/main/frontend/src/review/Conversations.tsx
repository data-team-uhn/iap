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

import ArticleOutlined from "@mui/icons-material/ArticleOutlined";
import QuestionAnswerOutlined from "@mui/icons-material/QuestionAnswerOutlined";
import { Box, ButtonBase, Link, Stack, Typography } from "@mui/material";

import { getPassageTint } from "@iap/documents-pdf-viewer/passageStyles";
import { getCutShortStyle } from "@iap/frontend-commons/cutShortStyle";

import StandingTile from "../StandingTile";
import { EmptyBox } from "./IssuesGrid";
import NoteKindIcon from "./noteIcons";
import { PersonName } from "./people";
import { ReviewCards } from "./ReviewCards";
import { kindInfo, markOf, shortDate, type ReviewNote } from "./reviewData";

import type { ReviewActions } from "./FormReview";

// PRETOTYPE. A submission's conversations with the study team, as the review lists them: counted by where they stand,
// waiting on the reviewers, open, or resolved, the one chosen listing only those. Beside the page, each is a card
// opening in place; given the room, they are listed as an inbox, the one chosen read beside the list as a chat.

const FILTERS = [ [ "waiting", "Waiting on you" ], [ "open", "Open" ], [ "resolved", "Resolved" ] ] as const;
type Filter = typeof FILTERS[number][0];

const waiting = (note: ReviewNote) => Boolean(note.waitingOnUs) && !note.done;
const holds = (filter: Filter) => (note: ReviewNote) => (filter === "resolved" ? Boolean(note.done)
  : !note.done && (filter === "open" || waiting(note)));

// Which conversations are listed, waiting on the reviewers to start with when any are, and the tiles choosing them
function useFilter(conversations: ReviewNote[], dense: boolean) {
  const [ filter, setFilter ] = useState<Filter>(conversations.some(waiting) ? "waiting" : "open");
  const tiles = (
    <Box role="group" aria-label="Which conversations"
      sx={{ display: "grid", gap: 1, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
      {FILTERS.map(([ value, label ]) => (
        <StandingTile key={value} label={label} count={conversations.filter(holds(value)).length} dense={dense}
          chosen={filter === value} onChoose={() => setFilter(value)} />
      ))}
    </Box>
  );
  return { filter, shown: conversations.filter(holds(filter)), tiles };
}

const nothing = (filter: Filter) => (filter === "waiting" ? "Nothing waits on you" : "None");

// The conversations' entry, saying how many wait on the reviewers and how many they have not read
export function ConversationsName({ conversations }: { conversations: ReviewNote[] }) {
  const waitingCount = conversations.filter(waiting).length;
  const unread = conversations.filter(one => one.unread).length;
  return (
    <Typography variant="body2" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>
      {`Conversations (${String(conversations.length)})`}
      {(waitingCount > 0 || unread > 0) && (
        <Box component="span" sx={{ color: "text.secondary", fontWeight: "fontWeightRegular" }}>
          {[ waitingCount > 0 && ` · ${String(waitingCount)} waiting on you`, unread > 0 && ` · ${String(unread)} unread` ]
            .filter(Boolean).join("")}
        </Box>
      )}
    </Typography>
  );
}

// Beside the page: the tiles, and the conversations as cards opening in place
export function Conversations({ conversations, actions, about, onShow }: {
  conversations: ReviewNote[];
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
}) {
  const { filter, shown, tiles } = useFilter(conversations, true);
  return (
    <Stack spacing={1}>
      {tiles}
      {shown.length > 0 ? <ReviewCards notes={shown} actions={actions} about={about} onShow={onShow} />
        : <EmptyBox>{nothing(filter)}</EmptyBox>}
    </Stack>
  );
}

// Who said the last thing in a conversation, and when, as its line in the inbox starts
function LastSaid({ note }: { note: ReviewNote }) {
  const last = note.timeline?.at(-1);
  if (!last) {
    const reply = note.replies.at(-1);
    return reply ? <><PersonName user={reply.author} />{` · ${shortDate(reply.created)} · ${reply.text}`}</> : null;
  }
  const author = last.mine ? "You" : <PersonName user={last.author} />;
  const who = last.internal ? <>{author} (reviewers only)</> : last.side === "team" ? "Study team" : author;
  return <>{who}{` · ${last.held ? "not sent yet" : shortDate(last.sentAt ?? last.created)} · ${last.text}`}</>;
}

// One conversation in the inbox: what kind it is and what it is about, its words, the last thing said, and whether
// it waits on the reader or holds what they have not read
function Row({ note, about, chosen, onChoose }: {
  note: ReviewNote;
  about: (note: ReviewNote) => string;
  chosen: boolean;
  onChoose: () => void;
}) {
  const mark = markOf(note);
  return (
    <ButtonBase onClick={onChoose} aria-current={chosen ? "true" : undefined}
      sx={theme => ({ display: "flex", alignItems: "flex-start", gap: 1.25, width: "100%", textAlign: "start",
        p: 1.25, borderRadius: 1, border: 1, borderColor: chosen ? "primary.main" : "transparent",
        bgcolor: chosen ? theme.alpha(theme.palette.primary.main, 0.06) : undefined,
        "&:hover": { bgcolor: chosen ? theme.alpha(theme.palette.primary.main, 0.1) : "action.hover" } })}>
      <Box sx={theme => ({ display: "inline-flex", p: 0.75, borderRadius: "50%", flexShrink: 0, color: `${mark}.main`,
        bgcolor: getPassageTint(theme, mark, 0.5) })}>
        <NoteKindIcon kind={note.kind} sx={{ fontSize: "1rem" }} />
      </Box>
      <Stack sx={{ flex: 1, minWidth: 0, gap: 0.25 }}>
        <Typography variant="caption" noWrap sx={{ color: "text.secondary" }}>
          {kindInfo(note.kind).single} · {about(note)}
        </Typography>
        <Typography variant="body2"
          sx={{ fontWeight: note.unread ? "fontWeightBold" : "fontWeightMedium", ...getCutShortStyle(2) }}>
          {note.text}
        </Typography>
        <Typography variant="caption" noWrap sx={{ color: "text.secondary" }}><LastSaid note={note} /></Typography>
        {waiting(note) && (
          <Typography variant="caption" sx={theme => ({ alignSelf: "flex-start", mt: 0.25, px: 1, borderRadius: 2.5,
            fontWeight: "fontWeightMedium", color: "warning.main", bgcolor: theme.alpha(theme.palette.warning.main, 0.12) })}>
            Waiting on you
          </Typography>
        )}
      </Stack>
      {note.unread && (
        <Box aria-label="Not read yet" sx={{ width: 9, height: 9, mt: 0.75, borderRadius: "50%", flexShrink: 0,
          bgcolor: "primary.main" }} />
      )}
    </ButtonBase>
  );
}

// Given the room: the tiles, the conversations listed down the side, and the one chosen beside them, open as a chat,
// with the way to where it was raised; side by side once the page is wide enough, one over the other before that
export function ConversationInbox({ conversations, actions, about, onShow }: {
  conversations: ReviewNote[];
  actions: ReviewActions;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
}) {
  const { filter, shown, tiles } = useFilter(conversations, false);
  const [ picked, setPicked ] = useState<string>();
  const chosen = shown.find(one => one.id === picked) ?? shown.at(0);
  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
        <QuestionAnswerOutlined sx={{ color: "primary.main" }} />
        <Typography variant="h6" component="h3" sx={{ flex: 1 }}>Conversations</Typography>
      </Stack>
      {tiles}
      {chosen ? (
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "minmax(0, 1fr)",
          "@container (min-width: 720px)": { gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)",
            alignItems: "start" } }}>
          <Stack spacing={0.5} role="list" aria-label="Conversations">
            {shown.map(note => (
              <Box key={note.id} role="listitem">
                <Row note={note} about={about} chosen={note.id === chosen.id} onChoose={() => setPicked(note.id)} />
              </Box>
            ))}
          </Stack>
          {/* Kept in view while the list scrolls */}
          <Stack spacing={1} sx={{ position: "sticky", top: 0, minWidth: 0 }}>
            {(chosen.subjects.length > 0 || chosen.passage) && (
              <Link component="button" variant="body2" onClick={() => onShow(chosen)}
                sx={{ alignSelf: "flex-end", display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                <ArticleOutlined sx={{ fontSize: "1rem" }} />
                {chosen.passage ? "Show in the document" : "Show in the form"}
              </Link>
            )}
            <ReviewCards key={chosen.id} notes={[ chosen ]} actions={actions} about={about} onShow={onShow}
              selected={chosen.id} onSelected={() => undefined} />
          </Stack>
        </Box>
      ) : <EmptyBox>{nothing(filter)}</EmptyBox>}
    </Stack>
  );
}
