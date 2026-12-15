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

import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import MarkEmailUnreadOutlined from "@mui/icons-material/MarkEmailUnreadOutlined";
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined";
import { Box, Button, Chip, CircularProgress, List, ListItemButton, ListSubheader, Typography } from "@mui/material";
import { type SxProps, type Theme } from "@mui/material/styles";

import { howLongAgo } from "@iap/frontend-commons/dates";

import { DAYS, dayOf, type Notification } from "./notificationsModel";

// How the bell's dropdown and the What's new panel show notifications, alike

// What each kind of news looks like: good news, something waiting on the reader, or plain news
const TONES = {
  positive: { Icon: CheckCircleOutlined, colour: "success" },
  attention: { Icon: MarkEmailUnreadOutlined, colour: "warning" },
  plain: { Icon: NotificationsNoneOutlined, colour: "primary" },
} as const;

// Notifications newest first, grouped by day, each leading to what it is about
export function NotificationFeed({ notifications, onOpen, sx }: {
  notifications: Notification[];
  onOpen: (notification: Notification) => void;
  sx?: SxProps<Theme>;
}) {
  // The moment "how long ago" is told from, kept up with the list, which is read again every minute
  const [ now, setNow ] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);
  return (
    <List disablePadding sx={sx}>
      {DAYS.map(day => {
        const ofDay = notifications.filter(one => dayOf(one.created, now) === day);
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

// Marks them all read, busy until the server is done, and unavailable while none is unread
export function MarkAllRead({ notifications, unreadCount, readThese }: {
  notifications: Notification[];
  unreadCount: number;
  readThese: (chosen: Notification[]) => Promise<void>;
}) {
  const [ marking, setMarking ] = useState(false);
  return (
    <Button size="small" disabled={marking || unreadCount === 0} sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
      startIcon={marking ? <CircularProgress size={14} color="inherit" /> : undefined}
      onClick={() => {
        setMarking(true);
        void readThese(notifications).finally(() => setMarking(false));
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
    <ListItemButton disabled={!notification.subject} onClick={onOpen}
      sx={theme => ({ alignItems: "flex-start", gap: 1.5, px: 1, py: 1, borderRadius: 1, mb: 0.5,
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
              <Chip size="small" label={notification.by} sx={{ height: 18, fontSize: "0.7rem", color: "text.secondary",
                bgcolor: "action.selected", "& .MuiChip-label": { px: 0.75 } }} />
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
          {howLongAgo(notification.created, now)}
        </Typography>
      </Box>
      {!notification.read && (
        <Box aria-label="Not read yet" sx={{ width: 8, height: 8, mt: 0.75, flexShrink: 0, borderRadius: "50%",
          bgcolor: "primary.main" }} />
      )}
    </ListItemButton>
  );
}
