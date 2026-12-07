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
// PRETOTYPE. The AI's check of a new submission, just before it is sent, beside the page: what it found, the way the
// reviewers will read the submission, each finding to fix or to leave as it is, saying why; checked again once the
// team changed something; and then sent. What the AI suggested from the protocol is confirmed first.

import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import SendOutlined from "@mui/icons-material/SendOutlined";
import { Alert, Box, Button, CircularProgress, Stack, Typography } from "@mui/material";

import { type AiFinding, type AiPreReview, findingCounts } from "./aiFindings";
import { FindingCard } from "./PreSendDialog";

export interface AiCheck {
  review?: AiPreReview;
  // While the AI checks
  checking: boolean;
  // Whether the team asked to send, which the check stood in the way of
  canSend: boolean;
  onFix: (finding: AiFinding) => void;
  onRespond: (finding: AiFinding, text: string) => Promise<void>;
  onSend: () => void;
  // What sending is called, as the request's workflow names the step the check stood in the way of
  sendLabel?: string;
  onCheckAgain: () => void;
  // When the team last asked to send, to show the check then
  opened?: number;
}

export default function AiCheckPanel({ check, toConfirm }: {
  check: AiCheck;
  // What the AI suggested from the protocol that the team has yet to confirm, which holds the sending back
  toConfirm: number;
}) {
  const { review, checking } = check;
  if (checking || !review) {
    return (
      <Stack direction="row" spacing={1.5} sx={{ p: 2, alignItems: "center" }}>
        <CircularProgress size={20} sx={{ color: "assistant.main" }} />
        <Typography variant="body2">The AI is checking your submission the way the reviewers will read it…</Typography>
      </Stack>
    );
  }
  const topics = [ ...new Set(review.findings.map(finding => finding.topic)) ];
  const { changed, responded, left } = findingCounts(review.findings);
  const counts = [ changed && `${changed} changed`, responded && `${responded} left as ${responded === 1 ? "it is"
    : "they are"}, saying why`, left && `${left} not looked at yet` ].filter(Boolean).join(", ");
  return (
    <Stack spacing={2} sx={{ p: 1.5 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <AutoAwesomeOutlined sx={{ color: "assistant.main" }} />
        <Typography variant="subtitle1" component="h3">Checked by the AI</Typography>
      </Stack>
      <Typography variant="body2">
        {review.findings.length === 0 ? "The AI found nothing more to point out. You can send your submission."
          : `The AI read your submission the way the reviewers will, and has ${review.findings.length} ${
            review.findings.length === 1 ? "finding" : "findings"}. Fix what you agree with, then check again, or say `
            + "why you're leaving it as it is. The reviewers see what it still finds, with what you said."}
      </Typography>
      {review.summary && review.findings.length > 0 && (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>{review.summary}</Typography>
      )}
      {topics.map(topic => (
        <Stack key={topic} spacing={1}>
          <Typography variant="subtitle2" component="h4">{topic}</Typography>
          {review.findings.filter(finding => finding.topic === topic).map(finding => (
            <FindingCard key={finding.id} finding={finding} onFix={check.onFix} onRespond={check.onRespond} />
          ))}
        </Stack>
      ))}
      {counts && <Typography variant="body2" sx={{ color: "text.secondary" }}>{counts}</Typography>}
      {toConfirm > 0 && (
        <Alert severity="warning">
          {`${toConfirm} ${toConfirm === 1 ? "answer the AI suggested is" : "answers the AI suggested are"} still to `
            + "confirm. Confirm or change each one in the form before you send."}
        </Alert>
      )}
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {changed > 0 && <Button onClick={check.onCheckAgain}>Check again</Button>}
        <Button variant="contained" startIcon={<SendOutlined />} disabled={!check.canSend || toConfirm > 0}
          onClick={check.onSend}>
          {check.sendLabel ?? "Send"}
        </Button>
      </Box>
      {!check.canSend && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          Send it from the button under the last part, once you&apos;re ready.
        </Typography>
      )}
    </Stack>
  );
}
