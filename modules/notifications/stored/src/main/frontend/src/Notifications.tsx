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

import { useId, useState } from "react";

import DoneAll from "@mui/icons-material/DoneAll";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import { Badge, Box, Divider, IconButton, Popover, Tooltip, Typography } from "@mui/material";

import DelayedSpinner from "@iap/frontend-commons/components/DelayedSpinner";
import { TOUCH_TARGET } from "@iap/frontend-commons/touchTarget";

import { MarkAllRead, NotificationFeed } from "./NotificationFeed";
import { type Notification } from "./notificationsModel";
import { useNotificationAnnouncements, useNotifications, useOpenNotification } from "./useNotifications";

// The notifications bell in the app bar. Its badge counts the current user's unread notifications, and
// it lists them in a popover, with the button that marks them all read in its header. Selecting an entry
// marks it read and leads to what it is about. The bell also announces new notifications in the browser.
// It is an `iap/appBar/entry` extension, at the end of the bar.
function Notifications() {
  const [ anchor, setAnchor ] = useState<HTMLElement | null>(null);
  const { notifications, unreadCount, failed, reload, markAllRead } = useNotifications();
  const askToAnnounce = useNotificationAnnouncements(Boolean(anchor));
  const openNotification = useOpenNotification();
  const headingId = useId();

  const openList = (target: HTMLElement) => {
    setAnchor(target);
    askToAnnounce();
    void reload();
  };

  const follow = (notification: Notification) => {
    setAnchor(null);
    openNotification(notification);
  };

  const renderPlaceholder = (text: string) => <Typography variant="placeholder" sx={{ px: 2, py: 2 }}>{text}</Typography>;

  return (
    <>
      <Tooltip title="Notifications">
        <IconButton
          aria-label="Notifications"
          onClick={event => openList(event.currentTarget)}
          size="small"
          sx={TOUCH_TARGET}
        >
          { /* MUI hides the badge at 0, and shows 99+ above 99 */ }
          <Badge badgeContent={unreadCount} max={99} color="secondary">
            <NotificationsNoneIcon />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { role: "dialog", "aria-labelledby": headingId, sx: { width: 400,
          maxWidth: "calc(100vw - 32px)", display: "flex", flexDirection: "column", maxHeight: "min(70vh, 560px)" } } }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 2, px: 2, py: 1 }}>
          <Typography id={headingId} variant="subtitle1" component="h2" sx={{ flexGrow: 1 }}>Notifications</Typography>
          {notifications && notifications.length > 0 && (
            <MarkAllRead hasUnread={unreadCount > 0} onMarkAll={markAllRead} />
          )}
        </Box>
        <Divider />
        {failed && renderPlaceholder("The notifications could not be loaded")}
        {!failed && !notifications && <DelayedSpinner size={24} label="Loading the notifications" />}
        {notifications?.length === 0 && renderPlaceholder("You have no notifications")}
        {notifications && notifications.length > 0 && (
          <>
            {unreadCount === 0 && (
              <Typography variant="description" sx={{ display: "flex", alignItems: "center", gap: 1, px: 2,
                pt: 1.5 }}>
                <DoneAll fontSize="small" />
                You&apos;re all caught up
              </Typography>
            )}
            <NotificationFeed notifications={notifications} onOpen={follow} focusFirst
              sx={{ overflowY: "auto", minHeight: 0, px: 1, pb: 1 }} />
          </>
        )}
      </Popover>
    </>
  );
}

export default Notifications;
