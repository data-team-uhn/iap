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

import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";

import EditNoteOutlined from "@mui/icons-material/EditNoteOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import QuestionAnswerOutlined from "@mui/icons-material/QuestionAnswerOutlined";
import { Autocomplete, Button, Chip, Divider, MenuItem, Stack, TextField, Typography, type Theme } from "@mui/material";

import type { PassageKind } from "@iap/documents-pdf-viewer/marksModel";
import { chipStyle } from "@iap/frontend-commons/chipStyle";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import { loadTagDefinitions, type TagDefinition } from "@iap/tags/tagDefinitions";

import { CommentAudiences, isVisibilityLevel, type Visibility, type VisibilityLevel } from "./commentVisibility";
import NoteKindIcon from "./noteIcons";
import { kindInfo, NATURE_NAMES, NATURES, SEVERITIES, type Nature, type NoteKind, type Topic } from "./reviewData";
import VisibilityIcon from "./VisibilityIcon";

// A chip for a kind of note chosen, styled as a tag of its colour is: a soft tint, a readable shade of the colour for
// the text, a border mixing the two; kept under the pointer. Outlined like an unchosen one, so it keeps its size.
export function kindChip(theme: Theme, mark: PassageKind) {
  const style = chipStyle(theme, theme.palette[mark].light);
  const border = style?.border?.replace(/^1px solid /, "");
  return { ...style, border: undefined, borderColor: border, "&:hover": { backgroundColor: style?.backgroundColor } };
}

// PRETOTYPE: who a reply is for, as its composer offers the choice: what each is called, its icon and colour, and who
// reads it
type ReplyMode = "reply" | "reword" | "followUp";
// PRETOTYPE: beside a conversation with the study team, a reply is either for the team or for the reviewers only, the
// latter tinted as it shows in the timeline
const REPLY_MODES: Record<ReplyMode, { label: string; Icon: typeof LockOutlined; mark: PassageKind; said: string }> = {
  reply: { label: "Reviewers only", Icon: LockOutlined, mark: "discussion",
    said: "Only reviewers see this. The study team never does." },
  reword: { label: "Reword for the study team", Icon: EditNoteOutlined, mark: "issue",
    said: "The study team will get this wording. The issue itself stays as its author wrote it." },
  followUp: { label: "Study team", Icon: QuestionAnswerOutlined, mark: "issue",
    said: "Goes to the study team with your group's next round, under their answer." },
};

// What an issue's text says, by its type
export const ISSUE_PROMPTS: Record<Nature, string> = { "required-change": "What the study team needs to change",
  suggestion: "What the study team could consider", question: "What you want the study team to answer" };

// What a reviewer can write themselves
export const WRITTEN: NoteKind[] = [ "issue", "comment" ];

// PRETOTYPE: what each visibility is called where a comment's readers are chosen, and what its text is asked for as
const VISIBILITY_CHOICES: Record<VisibilityLevel, string> = { private: "Only me", group: "My group",
  people: "Specific reviewers or groups", reviewers: "All reviewers" };
const COMMENT_PROMPTS: Record<VisibilityLevel, string> = { private: "A comment only you will see",
  group: "What you want to ask or tell your group", people: "What you want to ask or tell them",
  reviewers: "What you want to ask or tell the other reviewers" };
// The order from fewest readers to most, for a comment others replied to, which can only be read more widely
const WIDER: Record<VisibilityLevel, VisibilityLevel[]> = { private: [ "private", "group", "people", "reviewers" ],
  group: [ "group", "reviewers" ], people: [ "people", "reviewers" ], reviewers: [ "reviewers" ] };

// The risks the reviewer's groups weigh, in the schema's order, which an issue can be filed under; and every risk, to
// name one that is not theirs
// PRETOTYPE: and what a new issue is unless the reviewer says otherwise, as their group usually asks
export const ReviewerTopics = createContext<{ mine: Topic[]; all: Map<string, Topic>; nature?: Nature }>(
  { mine: [], all: new Map() });

// PRETOTYPE. Writing a note: which kind, for an issue its type, how serious a required change is, and under which
// risk, and what it says. The risk is chosen for the reviewer when only one of theirs draws on what the note is about.
export default function Composer({ kinds, initialKind, initialText = "", initialSeverity, initialNature, initialTopic,
  initialCitation = "", initialVisibility, widenOnly = false, about = [], saveLabel = "Add", reword, followUp, onSave,
  onCancel, focusOnOpen = true, cancellable = true, actions }: {
  // PRETOTYPE: whether it offers to cancel, which a reply field kept open under a conversation does not
  cancellable?: boolean;
  // PRETOTYPE: other buttons, before its own, such as resolving the conversation it answers
  actions?: ReactNode;
  // PRETOTYPE: whether it takes the focus as it opens, which a reply field already open under a conversation does not
  focusOnOpen?: boolean;
  // The kinds to choose between; none for a reply
  kinds: NoteKind[];
  initialKind?: NoteKind;
  initialText?: string;
  initialSeverity?: string;
  // The issue's type to start with; the reviewer group's usual one if absent
  initialNature?: Nature;
  // The risk to start with, by path; empty for none
  initialTopic?: string;
  // PRETOTYPE: the policy an issue rests on, to start with
  initialCitation?: string;
  // PRETOTYPE: a comment's readers to start with, as when changing it; the last chosen for a new one. Once others
  // replied, it can only be read more widely
  initialVisibility?: Visibility;
  widenOnly?: boolean;
  // What the note is about: questions and documents, by schema path
  about?: string[];
  saveLabel?: string;
  // PRETOTYPE: a reply to a colleague's issue going to the study team can instead reword it for them, starting from
  // the wording they would get now; first, when asked
  reword?: { wording: string; first?: boolean; onSave: (text: string) => Promise<void> };
  // PRETOTYPE: a reply to a point the study team answered can instead follow it up, for them, in the next letter;
  // first, when asked
  followUp?: { first?: boolean; onSave: (text: string) => Promise<void>; only?: boolean };
  // The topic is empty for none, and undefined unless the note is an issue, as its type and policy are; the severity is
  // undefined unless it is a required change
  onSave: (kind: NoteKind, text: string, severity?: string, topic?: string, nature?: Nature, citation?: string,
    visibility?: Visibility) => Promise<void>;
  onCancel: () => void;
}) {
  const [ kind, setKind ] = useState<NoteKind>(initialKind ?? kinds.at(0) ?? "comment");
  // PRETOTYPE: who a reply is for: the reviewers, or the study team, as a wording or a follow-up
  const [ mode, setMode ] = useState<ReplyMode>(reword?.first ? "reword" : followUp?.first ? "followUp" : "reply");
  const rewording = mode === "reword";
  const [ text, setText ] = useState(reword?.first ? reword.wording : initialText);
  // Rewording starts from the letter's wording, unless something is written already; anything else from nothing,
  // unless the wording was changed
  const toMode = (next: ReplyMode) => {
    if (reword && next === "reword" && !text.trim()) {
      setText(reword.wording);
    } else if (reword && next !== "reword" && text === reword.wording) {
      setText("");
    }
    setMode(next);
  };
  // Beside a conversation with the study team, the team comes first, as the conversation is theirs
  const modes = followUp?.only ? [ "followUp" as const ] : followUp ? [ "followUp" as const, "reply" as const ]
    : [ "reply" as const, ...reword ? [ "reword" as const ] : [] ];
  const [ severity, setSeverity ] = useState(initialSeverity ?? "medium");
  const { mine, all, nature: usual = "required-change" } = useContext(ReviewerTopics);
  const [ nature, setNature ] = useState<Nature>(initialNature ?? usual);
  const fitting = mine.filter(topic => topic.sources.some(source => about.includes(source)));
  const [ topic, setTopic ] = useState(initialTopic ?? (fitting.length === 1 ? fitting[0].path : ""));
  const [ citation, setCitation ] = useState(initialCitation);
  // PRETOTYPE: who a comment is for, as last chosen, and who was picked
  const audience = useContext(CommentAudiences);
  const [ lastLevel, setLastLevel ] = useStoredSetting<VisibilityLevel>("iap.review.commentVisibility", "private",
    isVisibilityLevel);
  const [ level, setLevel ] = useState<VisibilityLevel>(initialVisibility?.level
    ?? (lastLevel === "group" && !audience.myGroup ? "private" : lastLevel));
  const [ picked, setPicked ] = useState<string[]>(initialVisibility?.audience ?? []);
  const levels = widenOnly && initialVisibility ? WIDER[initialVisibility.level] : WIDER.private;
  const pickable = [ ...audience.groups.map(one => ({ ...one, kind: "Groups" })),
    ...audience.people.map(one => ({ ...one, kind: "Reviewers" })) ];
  const unpicked = kind === "comment" && kinds.length > 0 && level === "people" && picked.length === 0;
  // A new comment's button says who it goes to, as the moment to notice it
  const pickedName = pickable.find(one => one.name === picked[0])?.label;
  const shareLabel = level === "private" ? "Save for me"
    : level === "group" ? `Share with ${audience.myGroup?.label ?? "my group"}`
      : level === "reviewers" ? "Share with all reviewers"
        : picked.length === 1 && pickedName ? `Share with ${pickedName}`
          : picked.length > 1 ? `Share with ${picked.length} reviewers or groups` : "Share";
  // Those drawing on what the note is about first; and the one it starts with, even when not the reviewer's own
  const others = mine.filter(one => !fitting.includes(one));
  const outside = topic && !mine.some(one => one.path === topic) ? topic : undefined;
  const [ saving, setSaving ] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const [ severities, setSeverities ] = useState<TagDefinition[]>([]);
  useEffect(() => {
    void loadTagDefinitions("severity").then(setSeverities);
  }, []);
  // Into the field as soon as it opens, since opening it is asking to write
  useEffect(() => {
    if (focusOnOpen) {
      field.current?.focus();
    }
  }, [ focusOnOpen ]);

  const save = async () => {
    if (!text.trim() || unpicked) {
      return;
    }
    setSaving(true);
    try {
      if (reword && mode === "reword") {
        await reword.onSave(text.trim());
        return;
      }
      if (followUp && mode === "followUp") {
        await followUp.onSave(text.trim());
        return;
      }
      const issue = kind === "issue";
      if (kind === "comment" && kinds.length > 0 && !initialVisibility) {
        setLastLevel(level);
      }
      await onSave(kind, text.trim(), issue && nature === "required-change" ? severity : undefined,
        issue ? topic : undefined, issue ? nature : undefined, issue ? citation.trim() : undefined,
        kind === "comment" && kinds.length > 0 ? { level, audience: level === "people" ? picked : [] } : undefined);
    } finally {
      setSaving(false);
    }
  };

  // PRETOTYPE: writing for the reviewers only beside a conversation with the study team, the composer is tinted as
  // what it writes will be, so it is not taken for a message to the team
  const internal = mode === "reply" && followUp !== undefined;
  return (
    <Stack spacing={1} onClick={event => event.stopPropagation()}
      sx={theme => (internal ? { bgcolor: theme.alpha(theme.palette.warning.main, 0.1), borderRadius: 1, p: 1, m: -1 }
        : {})}>
      {/* Chips in the colours of the kinds, as the note filters are, the chosen one filled */}
      {kinds.length > 1 && (
        <Stack direction="row" role="radiogroup" aria-label="What to write" sx={{ gap: 0.75, flexWrap: "wrap" }}>
          {kinds.map(one => {
            const { mark, choice } = kindInfo(one);
            return (
              <Chip
                key={one} size="small" label={choice} role="radio" aria-checked={kind === one}
                icon={<NoteKindIcon kind={one} />}
                variant="outlined" onClick={() => setKind(one)}
                // The chosen one cannot be unchosen, so it does not answer the pointer
                // Its kind's icon on each; the one chosen tinted in its colour, the others grey, as the notes shown are
                sx={theme => ({ "& .MuiChip-icon": { color: "inherit" },
                  ...kind === one ? { ...kindChip(theme, mark), cursor: "default" }
                    : { borderColor: "divider", color: "text.secondary" } })}
              />
            );
          })}
        </Stack>
      )}
      {/* PRETOTYPE: a reply for the reviewers, or, for the study team, the issue reworded or followed up, chosen as
          the kinds are, saying who reads it */}
      {modes.length > 1 && (
        <>
          <Stack direction="row" role="radiogroup" aria-label="Who it is for" sx={{ gap: 0.75, flexWrap: "wrap" }}>
            {modes.map(one => {
              const { label, Icon, mark } = REPLY_MODES[one];
              return (
                <Chip
                  key={one} size="small" label={label} role="radio" aria-checked={mode === one} icon={<Icon />}
                  variant="outlined" onClick={() => toMode(one)}
                  sx={theme => ({ "& .MuiChip-icon": { color: "inherit" },
                    ...mode === one ? { ...kindChip(theme, mark), cursor: "default" }
                      : { borderColor: "divider", color: "text.secondary" } })}
                />
              );
            })}
          </Stack>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>{REPLY_MODES[mode].said}</Typography>
        </>
      )}
      {kind === "issue" && (
        <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
          <TextField
            select size="small" label="Type" value={nature} onChange={event => setNature(event.target.value as Nature)}
            sx={{ width: 170 }}
          >
            {NATURES.map(one => <MenuItem key={one} value={one}>{NATURE_NAMES[one]}</MenuItem>)}
          </TextField>
          {/* Only a required change is as serious as its severity */}
          {nature === "required-change" && (
            <TextField
              select size="small" label="Importance" value={severity} onChange={event => setSeverity(event.target.value)}
              sx={{ width: 150 }}
            >
              {SEVERITIES.map(one => (
                <MenuItem key={one} value={one}>{severities.find(tag => tag.name === one)?.label ?? one}</MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            select size="small" label="Topic" value={topic} onChange={event => setTopic(event.target.value)}
            sx={{ flex: 1, minWidth: 200 }}
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          >
            <MenuItem value=""><em>None</em></MenuItem>
            {outside && <MenuItem value={outside}>{all.get(outside)?.label ?? outside.split("/").at(-1)}</MenuItem>}
            {fitting.map(one => <MenuItem key={one.path} value={one.path}>{one.label}</MenuItem>)}
            {fitting.length > 0 && others.length > 0 && <Divider />}
            {others.map(one => <MenuItem key={one.path} value={one.path}>{one.label}</MenuItem>)}
          </TextField>
          {/* PRETOTYPE: the policy it rests on, printed with it in the letter */}
          <TextField
            size="small" label="Policy" value={citation} onChange={event => setCitation(event.target.value)}
            placeholder="Such as TCPS 2, Art. 5.5A" sx={{ flex: 1, minWidth: 180 }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
      )}
      {/* PRETOTYPE: who reads a comment, and, picked among the submission's reviewers, who exactly */}
      {kind === "comment" && kinds.length > 0 && (
        <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap" }}>
          <TextField
            select size="small" label="Visible to" value={level}
            onChange={event => setLevel(event.target.value as VisibilityLevel)} sx={{ minWidth: 200 }}
          >
            {levels.map(one => (
              <MenuItem key={one} value={one} disabled={one === "group" && !audience.myGroup}>
                <VisibilityIcon level={one} fontSize="small" sx={{ mr: 1, verticalAlign: "middle",
                  color: "text.secondary" }} />
                {one === "group" && audience.myGroup ? `My group (${audience.myGroup.label})` : VISIBILITY_CHOICES[one]}
              </MenuItem>
            ))}
          </TextField>
          {level === "people" && (
            <Autocomplete
              multiple size="small" sx={{ flex: 1, minWidth: 220 }}
              options={pickable} groupBy={one => one.kind} getOptionLabel={one => one.label}
              value={pickable.filter(one => picked.includes(one.name))}
              isOptionEqualToValue={(one, other) => one.name === other.name}
              onChange={(_event, chosen) => setPicked(chosen.map(one => one.name))}
              renderInput={params => <TextField {...params} label="Reviewers or groups" />}
            />
          )}
        </Stack>
      )}
      <TextField
        inputRef={field} multiline minRows={2} maxRows={8} fullWidth size="small" value={text}
        placeholder={rewording ? "How the study team should read it"
          : mode === "followUp" && followUp?.only ? "Your answer to the study team"
            : mode === "followUp" ? "What you ask the study team next" : kinds.length === 0 ? "Your reply" : kind === "issue" ? ISSUE_PROMPTS[nature]
              : COMMENT_PROMPTS[level]}
        onChange={event => setText(event.target.value)}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            void save();
          } else if (event.key === "Escape") {
            onCancel();
          }
        }}
        slotProps={{ htmlInput: { "aria-label": "What to write" } }}
      />
      <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
        {actions}
        {cancellable && <Button size="small" onClick={onCancel}>Cancel</Button>}
        <Button size="small" variant="contained" disabled={saving || !text.trim() || unpicked}
          onClick={() => void save()}>
          {rewording ? "Use this wording" : mode === "followUp" && followUp?.only ? "Send to the study team"
            : mode === "followUp" ? "Add follow-up" : kind === "comment" && kinds.length > 0 && !initialVisibility ? shareLabel
              : saveLabel}
        </Button>
      </Stack>
    </Stack>
  );
}
