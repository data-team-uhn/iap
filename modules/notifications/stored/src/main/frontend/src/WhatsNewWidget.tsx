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

import FiberManualRecord from "@mui/icons-material/FiberManualRecord";
import { Box, Button, List, ListItemButton, ListItemText, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import { useWidgetFill } from "@iap/frontend-commons/components/Widget";

import { howLongAgo, SHOWN } from "./notificationsModel";
import { useNotifications } from "./useNotifications";

// The dashboard widget saying what happened lately to what the current user follows, from the notifications the bell
// holds: the newest first, those not read yet marked, each leading to what it is about. Marking them read here marks
// them read under the bell too.
function WhatsNewWidget() {
  const navigate = useNavigate();
  const { notifications, unreadCount, failed, read } = useNotifications();
  // Filling the widget's height, the list scrolls inside it
  const filling = useWidgetFill();
  // The moment "how long ago" is told from, kept up with the list, which is read again every minute
  const [ now, setNow ] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);
  if (failed) {
    return <Typography variant="body2" sx={{ color: "text.secondary" }}>The notifications could not be loaded</Typography>;
  }
  if (notifications.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        Nothing new yet. You&apos;ll see here when reviewers act on your studies.
      </Typography>
    );
  }
  return (
    <Stack spacing={1} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
      <List disablePadding sx={filling ? { flex: 1, minHeight: 0, overflowY: "auto" } : undefined}>
        {notifications.slice(0, SHOWN).map(notification => (
          <ListItemButton key={notification.path} disabled={!notification.subject} sx={{ alignItems: "flex-start",
            gap: 1, px: 1, borderRadius: 1 }}
          onClick={() => notification.subject && void navigate(notification.subject)}>
            {/* Not read yet, marked by a dot, as well as in bold */}
            <Box sx={{ width: 10, pt: 0.75, flexShrink: 0, color: "primary.main" }}>
              {!notification.read && <FiberManualRecord sx={{ fontSize: 10 }} aria-label="Not read yet" />}
            </Box>
            <ListItemText primary={notification.message} secondary={howLongAgo(notification.created, now)}
              slotProps={{ primary: { sx: { fontWeight: notification.read ? undefined : "fontWeightBold" } } }} />
          </ListItemButton>
        ))}
      </List>
      {unreadCount > 0 && (
        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
          <Button size="small" onClick={() => void read()}>Mark all as read</Button>
        </Box>
      )}
    </Stack>
  );
}

export default WhatsNewWidget;
