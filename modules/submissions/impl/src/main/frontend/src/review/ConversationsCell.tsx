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

import { useEffect, useState } from "react";

import QuestionAnswerOutlined from "@mui/icons-material/QuestionAnswerOutlined";
import { Badge, Box, Chip, Typography } from "@mui/material";

import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";

import { PersonName } from "./people";

// PRETOTYPE. Where a submission's conversations stand for the reviewer reading the queue: how many wait on them, the
// study team having spoken last, how many hold what they have not read, and the latest word. Only the conversations
// the reader may read come back from the server: those with the study team, every reviewer's, and their group's.

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const created = (node: Node) => text(node.dated) || text(node["jcr:created"]);
const childrenOf = (node: Node, type: string) => Object.values(node).filter(isNode)
  .filter(child => child["jcr:primaryType"] === type).sort((a, b) => Date.parse(created(a)) - Date.parse(created(b)));

interface Standing { waiting: number; unread: number; latest?: { author: string; text: string } }

export function standingOf(conversations: Node, me: string): Standing {
  let waiting = 0;
  let unread = 0;
  let latest: Node | undefined;
  for (const lane of childrenOf(conversations, "sub:Lane")) {
    for (const thread of childrenOf(lane, "sub:Thread")) {
      // What the other side holds is not theirs to see yet
      const said = childrenOf(thread, "sub:Message").filter(message => message.held !== true);
      const read = isNode(thread.reads) ? text(thread.reads[me]) : "";
      if (text(lane.audience) === "team" && text(thread.state) !== "resolved" && text(said.at(-1)?.side) === "team") {
        waiting += 1;
      }
      if (said.some(message => message.author !== me && (!read || Date.parse(created(message)) > Date.parse(read)))) {
        unread += 1;
      }
      const last = said.at(-1);
      if (last && (!latest || Date.parse(created(last)) > Date.parse(created(latest)))) {
        latest = last;
      }
    }
  }
  return { waiting, unread, latest: latest && { author: text(latest.author), text: text(latest.text) } };
}

export default function ConversationsCell({ path, me }: { path: string; me: string }) {
  const doFetch = useAuthenticatedFetch();
  const [ standing, setStanding ] = useState<Standing>({ waiting: 0, unread: 0 });
  useEffect(() => {
    let current = true;
    void doFetch(`${path}/conversations.4.json`)
      .then(response => (response.ok ? response.json() as Promise<Node> : undefined))
      .then(conversations => current && conversations && setStanding(standingOf(conversations, me)))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [ doFetch, path, me ]);
  const { waiting, unread, latest } = standing;
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%", height: "100%", minWidth: 0 }}>
      <Badge badgeContent={unread} color="primary">
        <QuestionAnswerOutlined fontSize="small" sx={{ color: latest ? "text.secondary" : "text.disabled" }} />
      </Badge>
      {waiting > 0 && (
        <Chip size="small" color="warning" variant="outlined" sx={{ flexShrink: 0 }}
          label={`${String(waiting)} waiting on you`} />
      )}
      <Typography variant="body2" sx={{ color: latest ? "text.primary" : "text.disabled", minWidth: 0,
        fontWeight: unread ? "fontWeightBold" : undefined, overflow: "hidden", textOverflow: "ellipsis",
        whiteSpace: "nowrap" }}>
        {latest ? <><PersonName user={latest.author} />: {latest.text}</> : "No conversations"}
      </Typography>
    </Box>
  );
}
