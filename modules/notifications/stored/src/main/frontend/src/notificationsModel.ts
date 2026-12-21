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

// What a stored notification is, where they live, how to read one out of a listing row, and how to group them by
// day. The requests are in useNotifications.

import { getDayHeading } from "@iap/frontend-commons/dates";
import { type EntityRow } from "@iap/frontend-commons/entityGrid/pagination";
import { pathOf } from "@iap/frontend-commons/serializedNode";

/** Where the stored notifications live. */
export const NOTIFICATIONS_PATH = "/Notifications";

/** The property naming who a notification is for. `@me` is resolved to the caller by the server. */
export const RECIPIENT = "recipient";

/** The property holding the read marker. A filter value of `false` matches an unread one. */
export const READ = "read";

/** One thing the current user was told. */
export interface Notification {
  /** The path of the notification, where the read marker is posted. */
  path: string;
  /** The rendered message to show. */
  message: string;
  /** Whether the recipient has marked it read. */
  read: boolean;
  /** The path of what it is about, to link to. It may have been deleted since. */
  subject?: string;
  /** When it was stored, as an ISO 8601 date and time. */
  created?: string;
}

/**
 * Reads one notification out of a listing row.
 *
 * @param row one row of a `.paginate.json` listing
 * @returns what that row says, with anything unreadable left out
 */
export function parseNotification(row: EntityRow): Notification {
  return {
    path: pathOf(row),
    message: typeof row.message === "string" ? row.message : "",
    // Accepts the read marker as a boolean or as the string "true"
    read: row.read === true || row.read === "true",
    subject: typeof row.subject === "string" ? row.subject : undefined,
    created: typeof row["jcr:created"] === "string" ? row["jcr:created"] : undefined,
  };
}

/** Where to post to mark the notification at this path read. */
export const markReadUrl = (path: string): string => `${path}.markRead.json`;

/** Where to post to mark all the caller's notifications read. */
export const MARK_ALL_READ_URL = `${NOTIFICATIONS_PATH}.markAllRead.json`;

/** The heading for notifications whose time cannot be read. */
const UNDATED_HEADING = "Earlier";

/**
 * Groups notifications under the day they came on.
 *
 * @param notifications the notifications, newest first
 * @param now the current time, in milliseconds
 * @returns each day's heading, newest first, with its notifications in the order given
 */
export function groupByDay(notifications: Notification[], now: number): [string, Notification[]][] {
  const days = new Map<string, Notification[]>();
  notifications.forEach(one => {
    const day = getDayHeading(one.created, now) ?? UNDATED_HEADING;
    days.set(day, [ ...days.get(day) ?? [], one ]);
  });
  return [ ...days ];
}
