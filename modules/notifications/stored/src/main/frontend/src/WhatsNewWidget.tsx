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

import { useWidgetFill } from "@iap/frontend-commons/components/Widget";

import { MarkAllRead, NotificationFeed } from "./NotificationFeed";
import { useNotifications } from "./useNotifications";

// One dashboard widget extension, as the dashboard hands it to the widget it renders
type WidgetExtension = Record<string, unknown>;

const text = (extension: WidgetExtension | undefined, key: string) =>
  typeof extension?.[key] === "string" ? extension[key] : undefined;

// The dashboard widget saying what happened lately to what the current user follows, from the notifications the bell
// holds, shown as the bell shows them; opening one reads it. It draws its own header, to mark them all read from it,
// which marks them read under the bell too.
function WhatsNewWidget({ extension }: { extension?: WidgetExtension }) {
  const navigate = useNavigate();
  // The bell announces new notifications already
  const { notifications, unreadCount, failed, readThese } = useNotifications({ announce: false });
  // Filling the widget's height, the list scrolls inside it
  const filling = useWidgetFill();
  const title = text(extension, "ext:name");
  const subtitle = text(extension, "ext:subtitle");
  return (
    // What the dashboard's tour knows it by
    <Stack data-tour="whats-new" spacing={1} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {title && <Typography variant="h6">{title}</Typography>}
          {subtitle && <Typography variant="description">{subtitle}</Typography>}
        </Box>
        {notifications.length > 0 && (
          <MarkAllRead notifications={notifications} unreadCount={unreadCount} readThese={readThese} />
        )}
      </Box>
      {failed ? (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>The notifications could not be loaded</Typography>
      ) : notifications.length === 0 ? (
        // The bell over the message, in the middle of whatever room the widget has
        <Stack spacing={1.5} sx={{ flex: 1, alignItems: "center", justifyContent: "center", px: 2, py: 5,
          textAlign: "center" }}>
          <NotificationsNoneOutlined aria-hidden sx={{ fontSize: 40, color: "text.disabled" }} />
          <Typography variant="body2" sx={{ color: "text.secondary", maxWidth: "16rem" }}>
            {text(extension, "ext:emptyMessage") ?? "Nothing new yet."}
          </Typography>
        </Stack>
      ) : (
        <NotificationFeed notifications={notifications}
          sx={filling ? { flex: 1, minHeight: 0, overflowY: "auto" } : undefined}
          onOpen={notification => {
            void readThese([ notification ]);
            if (notification.subject) {
              void navigate(notification.subject);
            }
          }} />
      )}
    </Stack>
  );
}

export default WhatsNewWidget;
