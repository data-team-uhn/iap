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

import { Box, Button, CircularProgress, List, ListItem, ListItemButton, ListSubheader, Typography } from "@mui/material";
import { type SxProps, type Theme } from "@mui/material/styles";

import { formatTimeInDay } from "@iap/frontend-commons/dates";

import { groupByDay, type Notification } from "./notificationsModel";

interface NotificationFeedProps {
  notifications: Notification[];
  onOpen: (notification: Notification) => void;
  sx?: SxProps<Theme>;
}

// A list of notifications, newest first, grouped by the day they came on. Selecting one opens it.
export function NotificationFeed({ notifications, onOpen, sx }: NotificationFeedProps) {
  // The moment "how long ago" is counted from, moved on every minute
  const [ now, setNow ] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);
  return (
    <List disablePadding sx={sx}>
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
  notifications: Notification[];
  unreadCount: number;
  readThese: (chosen: Notification[]) => Promise<void>;
}

// The button that marks every listed notification read. It is disabled while the server is marking them, and while
// none is unread.
export function MarkAllRead({ notifications, unreadCount, readThese }: MarkAllReadProps) {
  const [ marking, setMarking ] = useState(false);
  return (
    <Button variant="text" size="small" disabled={marking || unreadCount === 0}
      sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
      startIcon={marking ? <CircularProgress size={14} color="inherit" /> : undefined}
      onClick={() => {
        setMarking(true);
        void readThese(notifications).finally(() => setMarking(false));
      }}>
      Mark all as read
    </Button>
  );
}

// One notification: what happened, and when. An unread one is tinted and has a dot.
function Entry({ notification, now, onOpen }: { notification: Notification; now: number; onOpen: () => void }) {
  return (
    <ListItem disablePadding sx={{ mb: 0.5 }}>
      <ListItemButton disabled={!notification.subject} onClick={onOpen}
        sx={theme => ({ alignItems: "flex-start", gap: 1.5, px: 1, py: 1, borderRadius: 1,
          bgcolor: notification.read ? "transparent" : theme.alpha(theme.palette.primary.main, 0.06) })}>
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
