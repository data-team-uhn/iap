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

import { Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import { useWidgetFill, WidgetHeader } from "@iap/frontend-commons/components/Widget";
import { type DashboardExtension } from "@iap/frontend-commons/components/widgetDashboardModel";
import { textOf } from "@iap/frontend-commons/serializedNode";

import { MarkAllRead, NotificationFeed } from "./NotificationFeed";
import { useNotifications } from "./useNotifications";

// The dashboard widget saying what happened lately to what the current user follows, from the notifications the bell
// holds, shown as the bell shows them; opening one reads it. It draws its own header, to mark them all read from it,
// which marks them read under the bell too.
function WhatsNewWidget({ extension = {} }: { extension?: DashboardExtension }) {
  const navigate = useNavigate();
  const { notifications, unreadCount, failed, readThese } = useNotifications();
  // Filling the widget's height, the list scrolls inside it
  const filling = useWidgetFill();
  return (
    <Stack spacing={1} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
      <WidgetHeader
        title={textOf(extension, "ext:name")}
        subtitle={textOf(extension, "ext:subtitle")}
        action={notifications.length > 0 && (
          <MarkAllRead notifications={notifications} unreadCount={unreadCount} readThese={readThese} />
        )}
      />
      {failed ? (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>The notifications could not be loaded</Typography>
      ) : notifications.length === 0 ? (
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {textOf(extension, "ext:emptyMessage") ?? "Nothing new yet."}
        </Typography>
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
