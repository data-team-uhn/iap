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

import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined";
import { Box, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import { MarkAllRead, NotificationFeed } from "./NotificationFeed";
import { type Notification } from "./notificationsModel";
import { useNotifications } from "./useNotifications";

// One dashboard widget extension, as the dashboard hands it to the widget it renders
type WidgetExtension = Record<string, unknown>;

const text = (extension: WidgetExtension | undefined, key: string) =>
  typeof extension?.[key] === "string" ? extension[key] : undefined;

// The dashboard widget listing the current user's notifications, the same ones as the bell in the app bar. Selecting
// one marks it read and leads to what it is about. The widget draws its own header, with the button that marks them
// all read on the title's line. The title and subtitle come from the extension, which sets `ext:widgetHideHeader`.
function WhatsNewWidget({ extension }: { extension?: WidgetExtension }) {
  const navigate = useNavigate();
  // The bell is on the page too, and announces new notifications already
  const { notifications, unreadCount, loaded, failed, readThese } = useNotifications({ announce: false });
  const title = text(extension, "ext:name");
  const subtitle = text(extension, "ext:subtitle");

  const open = (notification: Notification) => {
    void readThese([ notification ]);
    if (notification.subject) {
      void navigate(notification.subject);
    }
  };

  return (
    <Stack spacing={1}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {title && <Typography variant="h6">{title}</Typography>}
          {subtitle && <Typography variant="description">{subtitle}</Typography>}
        </Box>
        {notifications.length > 0 && (
          <MarkAllRead notifications={notifications} unreadCount={unreadCount} readThese={readThese} />
        )}
      </Box>
      {failed && <Typography variant="placeholder">The notifications could not be loaded</Typography>}
      {loaded && notifications.length === 0 && (
        <Stack spacing={1.5} sx={{ alignItems: "center", px: 2, py: 5, textAlign: "center" }}>
          <NotificationsNoneOutlined aria-hidden sx={{ fontSize: 40, color: "text.disabled" }} />
          <Typography variant="placeholder">{text(extension, "ext:emptyMessage") ?? "Nothing new yet."}</Typography>
        </Stack>
      )}
      {notifications.length > 0 && (
        // There may be a hundred, so they scroll inside the widget
        <NotificationFeed notifications={notifications} onOpen={open} sx={{ maxHeight: 400, overflowY: "auto" }} />
      )}
    </Stack>
  );
}

export default WhatsNewWidget;
