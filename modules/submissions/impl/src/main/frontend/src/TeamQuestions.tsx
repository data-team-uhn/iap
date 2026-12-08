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

import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, ToggleButton, ToggleButtonGroup,
  Typography,
} from "@mui/material";

import { GroupChip } from "./review/people";
import { groupShortName, type ReviewNote } from "./review/reviewData";
import TeamConversation from "./TeamConversation";

// PRETOTYPE. The study team's questions to the reviewers, about parts of the submission: asking one of the groups
// that ask a question, and, in the review status, each question asked with what the group answered.

// Asking one of the groups that ask a question about it: which group, and what
export function TeamAskDialog({ about, groups, onClose, onSend }: {
  // The question asked about, as the form says it
  about: string;
  groups: { label: string; group: string }[];
  onClose: () => void;
  onSend: (group: string, text: string) => Promise<void>;
}) {
  const [ group, setGroup ] = useState(groups.at(0)?.group ?? "");
  const [ text, setText ] = useState("");
  const [ sending, setSending ] = useState(false);
  const [ failed, setFailed ] = useState<string>();
  const send = () => {
    setSending(true);
    setFailed(undefined);
    onSend(group, text.trim()).then(onClose, (error: unknown) => {
      setFailed(error instanceof Error ? error.message : "Not sent");
      setSending(false);
    });
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Ask the reviewers</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>{`About “${about}”`}</Typography>
          {groups.length > 1 && (
            <Box>
              <Typography variant="caption" component="div" sx={{ color: "text.secondary", mb: 0.5 }}>
                Which group to ask
              </Typography>
              <ToggleButtonGroup exclusive size="small" value={group}
                onChange={(_event, next: string | null) => next && setGroup(next)}>
                {groups.map(one => <ToggleButton key={one.group} value={one.group}>{one.label}</ToggleButton>)}
              </ToggleButtonGroup>
            </Box>
          )}
          <TextField multiline minRows={3} fullWidth label="Your question" value={text}
            onChange={event => setText(event.target.value)} error={Boolean(failed)} helperText={failed} />
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            The group gets it at once, and answers it here.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={sending || !text.trim() || !group} onClick={send}>Send</Button>
      </DialogActions>
    </Dialog>
  );
}

// The team's questions so far, each with the group it was for, what it was about and what the group answered, the
// team asking again in the same conversation
export default function TeamQuestions({ questions, labelOf, aboutOf, onAsk, onRead }: {
  questions: ReviewNote[];
  // What each group is called, by principal name
  labelOf: (group: string) => string;
  // What a question is about, as the form says it
  aboutOf: (question: ReviewNote) => string | undefined;
  onAsk?: (question: ReviewNote, text: string) => Promise<void>;
  onRead?: (threadPath: string) => void;
}) {
  if (questions.length === 0) {
    return null;
  }
  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>Your questions to the reviewers</Typography>
      <Stack spacing={1.5}>
        {questions.map(question => {
          const about = aboutOf(question);
          return (
            <Box key={question.id} sx={{ borderTop: 1, borderColor: "divider", pt: 1 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 0.5 }}>
                {question.group && <GroupChip label={groupShortName(labelOf(question.group))} mine={false} />}
                {about && <Typography variant="caption" sx={{ color: "text.secondary" }}>{`About “${about}”`}</Typography>}
              </Stack>
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{question.text}</Typography>
              <TeamConversation timeline={question.timeline}
                unreadThread={question.unread ? question.threadPath : undefined} onRead={onRead}
                onAsk={onAsk && !question.resolvedBy ? text => onAsk(question, text) : undefined} />
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
