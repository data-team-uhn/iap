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

import { useEffect, useRef, useState } from "react";

import QuestionAnswerOutlined from "@mui/icons-material/QuestionAnswerOutlined";
import { Box, Button, Stack, TextField, Typography } from "@mui/material";

import { type TimelineEntry } from "./review/reviewData";
import Timeline from "./review/Timeline";

// PRETOTYPE. Under a point the study team was sent, what went between them and its reviewers since, as the team reads
// it, and asking the reviewers about it, which goes to them at once. The point itself shows above it, and the team's
// answer being written under it.

export default function TeamConversation({ timeline, onAsk, unreadThread, onRead }: {
  timeline?: TimelineEntry[];
  onAsk?: (text: string) => Promise<void>;
  // The conversation, by path, while the team has not read what the reviewers sent there; and saying it read it
  unreadThread?: string;
  onRead?: (threadPath: string) => void;
}) {
  // Shown, the conversation is read, once for what it holds now
  const reading = useRef(onRead);
  useEffect(() => {
    reading.current = onRead;
  });
  useEffect(() => {
    if (unreadThread) {
      reading.current?.(unreadThread);
    }
  }, [ unreadThread ]);
  const [ asking, setAsking ] = useState(false);
  const [ text, setText ] = useState("");
  const [ sending, setSending ] = useState(false);
  const [ failed, setFailed ] = useState<string>();
  // Into the field as soon as it opens, since opening it is asking to write
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (asking) {
      field.current?.focus();
    }
  }, [ asking ]);
  // Neither the point, which shows above, nor the answer being written, which shows under
  const since = (timeline ?? []).filter(entry => !entry.first && !(entry.side === "team" && entry.held));
  const send = () => {
    if (!onAsk || !text.trim()) {
      return;
    }
    setSending(true);
    setFailed(undefined);
    onAsk(text.trim()).then(() => {
      setText("");
      setAsking(false);
    }, (error: unknown) => setFailed(error instanceof Error ? error.message : "Not sent"))
      .finally(() => setSending(false));
  };
  return (
    <Box sx={{ fontFamily: "fontFamily" }}>
      {since.length > 0 && <Timeline entries={since} reader="team" />}
      {onAsk && (asking ? (
        <Stack spacing={1} sx={{ mt: 1 }}>
          <TextField multiline minRows={2} fullWidth size="small" inputRef={field} label="Your question to the reviewers"
            value={text} onChange={event => setText(event.target.value)} error={Boolean(failed)} helperText={failed}
            sx={{ bgcolor: "background.paper" }} />
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            The reviewers get it at once, without waiting for your answers.
          </Typography>
          <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
            <Button size="small" onClick={() => setAsking(false)}>Cancel</Button>
            <Button size="small" variant="contained" disabled={sending || !text.trim()} onClick={send}>Send</Button>
          </Stack>
        </Stack>
      ) : (
        <Button size="small" startIcon={<QuestionAnswerOutlined />} sx={{ mt: 0.5, ml: -0.75 }}
          onClick={() => setAsking(true)}>
          Ask the reviewers about this
        </Button>
      ))}
    </Box>
  );
}
