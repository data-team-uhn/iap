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
import { Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import { WidgetHeader } from "@iap/frontend-commons/components/Widget";
import { type DashboardExtension } from "@iap/frontend-commons/components/widgetDashboardModel";
import { textOf } from "@iap/frontend-commons/serializedNode";

import { MarkAllRead, NotificationFeed } from "./NotificationFeed";
import { type Notification } from "./notificationsModel";
import { useNotifications } from "./useNotifications";

// The dashboard widget listing the current user's notifications. Selecting one marks it read and leads to what it is
// about. It draws its own header, to put the button that marks them all read on the title's line.
function WhatsNewWidget({ extension = {} }: { extension?: DashboardExtension }) {
  const navigate = useNavigate();
  // The bell is on the page too, and announces new notifications already
  const { notifications, unreadCount, loaded, failed, readThese } = useNotifications({ announce: false });

  const open = (notification: Notification) => {
    void readThese([ notification ]);
    if (notification.subject) {
      void navigate(notification.subject);
    }
  };

  return (
    <>
      <WidgetHeader
        title={textOf(extension, "ext:name")}
        subtitle={textOf(extension, "ext:subtitle")}
        action={notifications.length > 0 && (
          <MarkAllRead notifications={notifications} unreadCount={unreadCount} readThese={readThese} />
        )}
      />
      {failed && <Typography variant="placeholder">The notifications could not be loaded</Typography>}
      {loaded && notifications.length === 0 && (
        <Stack spacing={1.5} sx={{ alignItems: "center", px: 2, py: 5, textAlign: "center" }}>
          <NotificationsNoneOutlined aria-hidden sx={{ fontSize: 40, color: "text.disabled" }} />
          <Typography variant="placeholder">{textOf(extension, "ext:emptyMessage") ?? "Nothing new yet."}</Typography>
        </Stack>
      )}
      {notifications.length > 0 && (
        // There may be a hundred, so they scroll inside the widget
        <NotificationFeed notifications={notifications} onOpen={open} sx={{ maxHeight: 400, overflowY: "auto" }} />
      )}
    </>
  );
}

export default WhatsNewWidget;
