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

import { Box, Button, CircularProgress, List, ListItem, ListItemButton, ListSubheader, Typography } from "@mui/material";
import { type SxProps, type Theme } from "@mui/material/styles";

import { formatTimeInDay } from "@iap/frontend-commons/dates";
import { useAsyncAction } from "@iap/frontend-commons/useAsyncAction";

import { groupByDay, type Notification } from "./notificationsModel";

interface NotificationFeedProps {
  notifications: Notification[];
  onOpen: (notification: Notification) => void;
  // Puts the keyboard focus on the first notification once shown, for a list that opens over the page
  focusFirst?: boolean;
  sx?: SxProps<Theme>;
}

// A list of notifications, newest first, grouped by the day they came on. Selecting one opens it.
export function NotificationFeed({ notifications, onOpen, focusFirst, sx }: NotificationFeedProps) {
  const list = useRef<HTMLUListElement>(null);
  // On mount only, so that a notification arriving later does not take the focus away
  useEffect(() => {
    if (focusFirst) {
      list.current?.querySelector<HTMLElement>("[role=button]")?.focus();
    }
  }, [ focusFirst ]);
  // The moment "how long ago" is counted from, moved on every minute
  const [ now, setNow ] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);
  return (
    <List ref={list} disablePadding sx={sx}>
      {groupByDay(notifications, now).map(([ day, ofDay ]) => (
        <Box component="li" key={day}>
          <Box component="ul" sx={{ p: 0 }}>
            <ListSubheader disableSticky sx={{ px: 1, lineHeight: 2.5, bgcolor: "transparent",
              typography: "subheading" }}>
              {day}
            </ListSubheader>
            {ofDay.map(notification => (
              <Entry key={notification.path} notification={notification} now={now}
                onOpen={() => onOpen(notification)} />
            ))}
          </Box>
        </Box>
      ))}
    </List>
  );
}

interface MarkAllReadProps {
  hasUnread: boolean;
  onMarkAll: () => Promise<void>;
}

// The button that marks all the user's notifications read. While it works, and once none is unread, it
// is aria-disabled rather than disabled, so that it keeps the keyboard focus.
export function MarkAllRead({ hasUnread, onMarkAll }: MarkAllReadProps) {
  // Marking never rejects: a refusal shows the notifications as unread again
  const { working, run } = useAsyncAction<never>({ onFailure: () => undefined });
  const inactive = working || !hasUnread;
  return (
    <Button variant="text" size="small" aria-disabled={inactive}
      sx={{ flexShrink: 0, whiteSpace: "nowrap", "&[aria-disabled='true']": { color: "text.disabled", cursor: "default" } }}
      startIcon={working ? <CircularProgress size={14} color="inherit" aria-label="Marking them read" /> : undefined}
      onClick={() => {
        if (!inactive) {
          run(onMarkAll);
        }
      }}>
      Mark all as read
    </Button>
  );
}

interface EntryProps {
  notification: Notification;
  now: number;
  onOpen: () => void;
}

// One notification: what happened, and when. An unread one is tinted and has a dot.
function Entry({ notification, now, onOpen }: EntryProps) {
  return (
    <ListItem disablePadding sx={{ mb: 0.5 }}>
      <ListItemButton onClick={onOpen}
        sx={{ alignItems: "flex-start", gap: 1.5, px: 1, py: 1, borderRadius: 1,
          bgcolor: notification.read ? "transparent" : "background.tinted" }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: "fontWeightMedium" }}>{notification.message}</Typography>
          <Typography variant="caption">{formatTimeInDay(notification.created, now)}</Typography>
        </Box>
        {!notification.read && (
          <Box role="img" aria-label="Not read yet" sx={{ width: 8, height: 8, mt: 0.75, flexShrink: 0,
            borderRadius: "50%", bgcolor: "primary.main" }} />
        )}
      </ListItemButton>
    </ListItem>
  );
}
