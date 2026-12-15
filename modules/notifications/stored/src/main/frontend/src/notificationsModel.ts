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

// What a stored notification is, where they live, and how to read one out of a listing row. The
// requests are in useNotifications.

import { formatDay, formatTime, howLongAgo } from "@iap/frontend-commons/dates";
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

export function markReadUrl(notification: Notification): string {
  return `${notification.path}.markRead.json`;
}

/** The heading for notifications whose time cannot be read. */
const EARLIER = "Earlier";

// When a day of the reader's calendar began: the day of `now`, or one that many days before it. It counts calendar
// days, not 24 hours, since a day the clocks change on is shorter or longer.
function getMidnight(now: number, daysBefore = 0): number {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return midnight.setDate(midnight.getDate() - daysBefore);
}

/**
 * The heading for the day a notification came on, by the reader's calendar: "Today", "Yesterday", or a date such as
 * "Dec 3".
 *
 * @param created when it was stored, as an ISO 8601 date and time
 * @param now the moment it is read at
 * @returns the day's heading, or "Earlier" for a time that cannot be read
 */
export function dayOf(created: string | undefined, now: number): string {
  const at = created ? Date.parse(created) : NaN;
  if (Number.isNaN(at)) {
    return EARLIER;
  }
  if (at >= getMidnight(now)) {
    return "Today";
  }
  return at >= getMidnight(now, 1) ? "Yesterday" : formatDay(at, now);
}

/**
 * When a notification came, to show under the heading of its day: how long ago if it came today, or else the time.
 *
 * @param created when it was stored, as an ISO 8601 date and time
 * @param now the moment it is read at
 * @returns a text such as "2 hours ago" or "4:12 PM", empty for a time that cannot be read
 */
export function timeOf(created: string | undefined, now: number): string {
  const at = created ? Date.parse(created) : NaN;
  return Number.isNaN(at) || at >= getMidnight(now) ? howLongAgo(created, now) : formatTime(at);
}

/**
 * Groups notifications under the day they came on.
 *
 * @param notifications the notifications, newest first
 * @param now the moment they are read at
 * @returns each day's heading, newest first, with its notifications in the order given
 */
export function groupByDay(notifications: Notification[], now: number): [string, Notification[]][] {
  const days = new Map<string, Notification[]>();
  notifications.forEach(one => {
    const day = dayOf(one.created, now);
    days.set(day, [ ...days.get(day) ?? [], one ]);
  });
  return [ ...days ];
}
