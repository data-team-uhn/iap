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

import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import MarkEmailUnreadOutlined from "@mui/icons-material/MarkEmailUnreadOutlined";
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined";
import {
  Box, Button, CircularProgress, List, ListItem, ListItemButton, ListSubheader, Typography,
} from "@mui/material";
import { type SxProps, type Theme } from "@mui/material/styles";

import GroupChip from "@iap/frontend-commons/components/GroupChip";
import { DAY_HEADINGS, formatTimeAgo, getDayHeading } from "@iap/frontend-commons/dates";
import { useAsyncAction } from "@iap/frontend-commons/useAsyncAction";

import { type Notification } from "./notificationsModel";

// How the bell's dropdown and the What's new panel show notifications, alike

// What each kind of news looks like: good news, something waiting on the reader, or plain news
const TONES = {
  positive: { Icon: CheckCircleOutlined, colour: "success" },
  attention: { Icon: MarkEmailUnreadOutlined, colour: "warning" },
  plain: { Icon: NotificationsNoneOutlined, colour: "primary" },
} as const;

// Notifications newest first, grouped by day; opening one leads to what it is about
export function NotificationFeed({ notifications, onOpen, focusFirst, sx }: {
  notifications: Notification[];
  onOpen: (notification: Notification) => void;
  // Puts the keyboard focus on the first notification once shown, for a list that opens over the page
  focusFirst?: boolean;
  sx?: SxProps<Theme>;
}) {
  const list = useRef<HTMLUListElement>(null);
  // On mount only, so that a notification arriving later does not take the focus away
  useEffect(() => {
    if (focusFirst) {
      list.current?.querySelector<HTMLElement>("[role=button]")?.focus();
    }
  }, [ focusFirst ]);
  // The moment "how long ago" is told from, kept up with the list, which is read again every minute
  const [ now, setNow ] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);
  return (
    <List ref={list} disablePadding sx={sx}>
      {DAY_HEADINGS.map(day => {
        const ofDay = notifications.filter(one => getDayHeading(one.created, now) === day);
        return ofDay.length > 0 && (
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
        );
      })}
    </List>
  );
}

// The button that marks all the user's notifications read. While it works, and once none is unread, it
// is aria-disabled rather than disabled, so that it keeps the keyboard focus.
export function MarkAllRead({ hasUnread, onMarkAll }: { hasUnread: boolean; onMarkAll: () => Promise<void> }) {
  // Marking never rejects: a refusal shows the notifications as unread again
  const { working, run } = useAsyncAction<never>({ onFailure: () => undefined });
  const inactive = working || !hasUnread;
  return (
    <Button size="small" aria-disabled={inactive}
      sx={{ flexShrink: 0, whiteSpace: "nowrap",
        "&[aria-disabled='true']": { color: "text.disabled", cursor: "default" } }}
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

// One notification: who did it, as their chip, and what they did, then what it happened to and when, with the icon of
// its kind of news; not read yet, tinted, with a dot
function Entry({ notification, now, onOpen }: { notification: Notification; now: number; onOpen: () => void }) {
  const { Icon, colour } = TONES[notification.tone === "positive" || notification.tone === "attention"
    ? notification.tone : "plain"];
  // Named apart, the subject is told under what happened to it; otherwise the message names it
  const what = notification.headline ?? notification.message;
  const about = notification.headline ? notification.subjectTitle : undefined;
  return (
    <ListItem disablePadding sx={{ mb: 0.5 }}>
      <ListItemButton onClick={onOpen}
        sx={theme => ({ alignItems: "flex-start", gap: 1.5, px: 1, py: 1, borderRadius: 1,
          bgcolor: notification.read ? "transparent" : theme.alpha(theme.palette.primary.main, 0.06) })}>
        <Box sx={theme => ({ display: "flex", flexShrink: 0, p: 0.75, borderRadius: "50%", color: `${colour}.main`,
          bgcolor: theme.alpha(theme.palette[colour].main, 0.12) })}>
          <Icon sx={{ fontSize: "1.2rem" }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {/* Not a paragraph, which may not hold the chip */}
          <Typography variant="body2" component="div" sx={{ fontWeight: "fontWeightMedium" }}>
            {notification.headline && notification.by && (
              <Box component="span" sx={{ mr: 0.75, verticalAlign: "text-bottom" }}>
                <GroupChip label={notification.by} />
              </Box>
            )}
            {what}
          </Typography>
          {about && (
            <Typography variant="body2" sx={{ color: "text.secondary", overflow: "hidden", textOverflow: "ellipsis",
              whiteSpace: "nowrap" }}>
              {about}
            </Typography>
          )}
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {formatTimeAgo(notification.created, now)}
          </Typography>
        </Box>
        {!notification.read && (
          <Box role="img" aria-label="Not read yet" sx={{ width: 8, height: 8, mt: 0.75, flexShrink: 0,
            borderRadius: "50%", bgcolor: "primary.main" }} />
        )}
      </ListItemButton>
    </ListItem>
  );
}
