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
import { Box, Button, CircularProgress, List, ListItemButton, ListSubheader, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import GroupChip from "@iap/frontend-commons/components/GroupChip";
import { useWidgetFill } from "@iap/frontend-commons/components/Widget";

import { DAYS, dayOf, howLongAgo, type Notification } from "./notificationsModel";
import { useNotifications } from "./useNotifications";

// One dashboard widget extension, as the dashboard hands it to the widget it renders
type WidgetExtension = Record<string, unknown>;

const text = (extension: WidgetExtension | undefined, key: string) =>
  typeof extension?.[key] === "string" ? extension[key] : undefined;

// What each kind of news looks like: good news, something waiting on the reader, or plain news
const TONES = {
  positive: { Icon: CheckCircleOutlined, colour: "success" },
  attention: { Icon: MarkEmailUnreadOutlined, colour: "warning" },
  plain: { Icon: NotificationsNoneOutlined, colour: "primary" },
} as const;

// The dashboard widget saying what happened lately to what the current user follows, from the notifications the bell
// holds, newest first and grouped by day: what happened, with an icon for the kind of news, then what it happened to,
// then when; those not read yet marked by a dot and a tint, and each leading to what it is about, which reads it. It
// draws its own header, to mark them all read from it, which marks them read under the bell too.
function WhatsNewWidget({ extension }: { extension?: WidgetExtension }) {
  const navigate = useNavigate();
  const { notifications, unreadCount, failed, readThese } = useNotifications();
  // While the server marks them read, the button says so, the list showing them read already
  const [ marking, setMarking ] = useState(false);
  // Filling the widget's height, the list scrolls inside it
  const filling = useWidgetFill();
  // The moment "how long ago" is told from, kept up with the list, which is read again every minute
  const [ now, setNow ] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);
  // All the feed holds, the newest hundred, which scroll inside the widget; marking them all read marks every one
  const shown = notifications;
  const title = text(extension, "ext:name");
  const subtitle = text(extension, "ext:subtitle");
  return (
    <Stack spacing={1} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {title && <Typography variant="h6">{title}</Typography>}
          {subtitle && <Typography variant="description">{subtitle}</Typography>}
        </Box>
        {/* Always in its place, not to move the header, and unavailable while there is nothing to mark */}
        {shown.length > 0 && (
          <Button size="small" disabled={marking || unreadCount === 0} sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
            startIcon={marking ? <CircularProgress size={14} color="inherit" /> : undefined}
            onClick={() => {
              setMarking(true);
              void readThese(shown).finally(() => setMarking(false));
            }}>
            Mark all as read
          </Button>
        )}
      </Box>
      {failed ? (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>The notifications could not be loaded</Typography>
      ) : shown.length === 0 ? (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          Nothing new yet. You&apos;ll see here when reviewers act on your studies.
        </Typography>
      ) : (
        <List disablePadding sx={filling ? { flex: 1, minHeight: 0, overflowY: "auto" } : undefined}>
          {DAYS.map(day => {
            const ofDay = shown.filter(one => dayOf(one.created, now) === day);
            return ofDay.length > 0 && (
              <Box component="li" key={day}>
                <Box component="ul" sx={{ p: 0 }}>
                  <ListSubheader disableSticky sx={{ px: 1, lineHeight: 2.5, bgcolor: "transparent",
                    typography: "subheading" }}>
                    {day}
                  </ListSubheader>
                  {ofDay.map(notification => (
                    <Entry key={notification.path} notification={notification} now={now}
                      onOpen={() => {
                        // Opened, it is read
                        void readThese([ notification ]);
                        if (notification.subject) {
                          void navigate(notification.subject);
                        }
                      }} />
                  ))}
                </Box>
              </Box>
            );
          })}
        </List>
      )}
    </Stack>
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
        <Typography variant="body2" sx={{ fontWeight: "fontWeightMedium" }}>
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
        <Typography variant="caption" sx={{ color: "text.secondary" }}>{howLongAgo(notification.created, now)}</Typography>
      </Box>
      {!notification.read && (
        <Box aria-label="Not read yet" sx={{ width: 8, height: 8, mt: 0.75, flexShrink: 0, borderRadius: "50%",
          bgcolor: "primary.main" }} />
      )}
    </ListItemButton>
  );
}

export default WhatsNewWidget;
