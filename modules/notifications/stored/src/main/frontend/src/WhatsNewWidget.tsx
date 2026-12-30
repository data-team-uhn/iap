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

import DelayedSpinner from "@iap/frontend-commons/components/DelayedSpinner";
import LoadError from "@iap/frontend-commons/components/LoadError";
import { useWidgetFill, WidgetHeader } from "@iap/frontend-commons/components/Widget";
import { type DashboardExtension } from "@iap/frontend-commons/components/widgetDashboardModel";
import { textOf } from "@iap/frontend-commons/serializedNode";

import { MarkAllRead, NotificationFeed } from "./NotificationFeed";
import { useNotifications, useOpenNotification } from "./useNotifications";

// The dashboard widget saying what happened lately to what the current user follows, from the notifications the bell
// holds, shown as the bell shows them; opening one reads it. It draws its own header, to mark them all read from it,
// which marks them read under the bell too.
function WhatsNewWidget({ extension = {} }: { extension?: DashboardExtension }) {
  const { notifications, unreadCount, failed, reload, markAllRead } = useNotifications();
  const open = useOpenNotification();
  // Filling the widget's height, the list scrolls inside it
  const filling = useWidgetFill();
  return (
    <Box sx={filling ? { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 } : undefined}>
      <WidgetHeader
        title={textOf(extension, "ext:name")}
        subtitle={textOf(extension, "ext:subtitle")}
        action={notifications && notifications.length > 0 && (
          <MarkAllRead hasUnread={unreadCount > 0} onMarkAll={markAllRead} />
        )}
      />
      {failed && <LoadError title="The notifications could not be loaded" onRetry={reload} />}
      {!failed && !notifications && <DelayedSpinner size={24} label="Loading the notifications" />}
      {notifications?.length === 0 && (
        <Stack spacing={1.5} sx={{ alignItems: "center", px: 2, py: 5, textAlign: "center" }}>
          <NotificationsNoneOutlined aria-hidden sx={{ fontSize: 40, color: "text.disabled" }} />
          <Typography variant="placeholder">{textOf(extension, "ext:emptyMessage") ?? "Nothing new yet."}</Typography>
        </Stack>
      )}
      {notifications && notifications.length > 0 && (
        <NotificationFeed notifications={notifications} onOpen={open}
          sx={filling ? { flex: 1, minHeight: 0, overflowY: "auto" } : undefined} />
      )}
    </Box>
  );
}

export default WhatsNewWidget;
