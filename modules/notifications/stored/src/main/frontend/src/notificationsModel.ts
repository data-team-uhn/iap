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
  /** The sentence without the subject, for a list naming the subject apart, when its template has one. */
  headline?: string;
  /** The subject's title when it was stored. */
  subjectTitle?: string;
  /** What kind of news it is: `positive`, `attention` for something waiting on the recipient, or neither. */
  tone?: string;
  /** Who it is from, in a word or two, such as `REB`, which a list shows apart from the headline. */
  by?: string;
}

/**
 * Reads one notification out of a listing row.
 *
 * @param row one row of a `.paginate.json` listing
 * @returns what that row says, with anything unreadable left out
 */
export function parseNotification(row: EntityRow): Notification {
  return {
    path: String(row["@path"]),
    message: typeof row.message === "string" ? row.message : "",
    // Accepts the read marker as a boolean or as the string "true"
    read: row.read === true || row.read === "true",
    subject: typeof row.subject === "string" ? row.subject : undefined,
    created: typeof row["jcr:created"] === "string" ? row["jcr:created"] : undefined,
    headline: typeof row.headline === "string" ? row.headline : undefined,
    subjectTitle: typeof row.subjectTitle === "string" ? row.subjectTitle : undefined,
    tone: typeof row.tone === "string" ? row.tone : undefined,
    by: typeof row.by === "string" ? row.by : undefined,
  };
}

export function markReadUrl(notification: Notification): string {
  return `${notification.path}.markRead.json`;
}

/** What a feed groups the notifications whose time cannot be read under. */
const EARLIER = "Earlier";

// When the reader's calendar day began
function getMidnight(now: number): number {
  const midnight = new Date(now);
  return midnight.setHours(0, 0, 0, 0);
}

/**
 * The day a notification came on, as a feed heads it, by the reader's calendar: today, yesterday, or its date, such
 * as "Dec 3".
 *
 * @param created when it was stored, as an ISO 8601 date and time
 * @param now the moment it is read at
 * @returns the day's heading; a time that cannot be read counts as earlier
 */
export function dayOf(created: string | undefined, now: number): string {
  const at = created ? Date.parse(created) : NaN;
  if (Number.isNaN(at)) {
    return EARLIER;
  }
  const midnight = getMidnight(now);
  if (at >= midnight) {
    return "Today";
  }
  return at >= midnight - 24 * 3_600_000 ? "Yesterday" : formatDay(at, now);
}

/**
 * When in its day a notification came, under the heading `dayOf` gives it: how long ago if today, or else the time.
 *
 * @param created when it was stored, as an ISO 8601 date and time
 * @param now the moment it is read at
 * @returns such as "2 hours ago" or "4:12 PM"; empty for a time that cannot be read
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
