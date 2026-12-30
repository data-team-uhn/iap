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

// A date and time as the reader's locale writes them. The value is an ISO 8601 string, as the
// repository serializes dates. A value that is not a date gives an empty string, not "Invalid Date".
export function formatDate(value: unknown): string {
  const date = typeof value === "string" && value !== "" ? new Date(value) : undefined;
  return date === undefined || Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

// The relative words, such as "5 minutes ago", are English like the rest of the UI. Dates follow the reader's locale.
const RELATIVE_WORDS_LOCALE = "en";

// A moment in milliseconds, from an ISO 8601 string. NaN for anything that is not a date.
const parseTime = (value: string | undefined): number => (value ? Date.parse(value) : NaN);

// The local midnight that starts the day `daysBefore` days before the day of `now`. It counts calendar days, not 24
// hours, since a day the clocks change on is shorter or longer.
function getMidnight(now: number, daysBefore = 0): number {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return midnight.setDate(midnight.getDate() - daysBefore);
}

// How long before `now` a moment was, in the words of a feed: "just now", "5 minutes ago", "3 hours ago",
// "yesterday", "4 days ago", or past a week its date. Each counts whole units, so 23 and a half hours is
// "23 hours ago". The value is an ISO 8601 string, and one that is not a date gives an empty string.
export function formatTimeAgo(value: string | undefined, now: number): string {
  const at = parseTime(value);
  if (Number.isNaN(at)) {
    return "";
  }
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  const words = new Intl.RelativeTimeFormat(RELATIVE_WORDS_LOCALE, { numeric: "auto" });
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return words.format(-minutes, "minute");
  }
  if (minutes < 24 * 60) {
    return words.format(-Math.floor(minutes / 60), "hour");
  }
  const days = Math.floor(minutes / (24 * 60));
  return days < 7 ? words.format(-days, "day") : new Date(at).toLocaleDateString();
}

// The headings a feed groups its entries under, newest first
export const DAY_HEADINGS = [ "Today", "Yesterday", "Earlier this week", "Earlier" ] as const;
export type DayHeading = typeof DAY_HEADINGS[number];

// The heading for the day of a moment, by the reader's calendar: today, yesterday, earlier in the last seven days,
// or earlier still. The value is an ISO 8601 string, and one that is not a date counts as earlier.
export function getDayHeading(value: string | undefined, now: number): DayHeading {
  const at = parseTime(value);
  if (Number.isNaN(at)) {
    return "Earlier";
  }
  if (at >= getMidnight(now)) {
    return "Today";
  }
  if (at >= getMidnight(now, 1)) {
    return "Yesterday";
  }
  return at >= getMidnight(now, 6) ? "Earlier this week" : "Earlier";
}
