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

// The relative words, such as "5 minutes ago", are English like the rest of the UI. Days and times follow the
// reader's locale.
const RELATIVE_WORDS_LOCALE = "en";

// A moment in milliseconds, from an ISO 8601 string. NaN for anything that is not a date.
function parseTime(value: string | undefined): number {
  return value ? Date.parse(value) : NaN;
}

// How long before `now` a moment was, in minutes or hours: "just now", "5 minutes ago", "3 hours ago". Both are in
// milliseconds.
export function formatTimeAgo(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  const words = new Intl.RelativeTimeFormat(RELATIVE_WORDS_LOCALE, { numeric: "auto" });
  if (minutes < 1) {
    return "just now";
  }
  return minutes < 60 ? words.format(-minutes, "minute") : words.format(-Math.floor(minutes / 60), "hour");
}

// The day of a moment, such as "Dec 4", with the year when it is not the one of `now`. Both are in milliseconds.
export function formatDay(at: number, now: number): string {
  const day = new Date(at);
  return day.toLocaleDateString(undefined, { month: "short", day: "numeric",
    year: day.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
}

// The time of day of a moment in milliseconds, such as "4:12 PM"
export const formatTime = (at: number): string =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// The local midnight that starts the day `daysBefore` days before the day of `now`. It counts calendar days, not 24
// hours, since a day the clocks change on is shorter or longer.
export function getMidnight(now: number, daysBefore = 0): number {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return midnight.setDate(midnight.getDate() - daysBefore);
}

// The heading for the day of a moment, by the reader's calendar: "Today", "Yesterday", or a day such as "Dec 3".
// The value is an ISO 8601 string, and one that is not a date gives undefined.
export function getDayHeading(value: string | undefined, now: number): string | undefined {
  const at = parseTime(value);
  if (Number.isNaN(at)) {
    return undefined;
  }
  if (at >= getMidnight(now)) {
    return "Today";
  }
  return at >= getMidnight(now, 1) ? "Yesterday" : formatDay(at, now);
}

// A moment to show under its day's heading: how long ago if it is today, or else its time of day. The value is an
// ISO 8601 string, and one that is not a date gives an empty string.
export function formatTimeInDay(value: string | undefined, now: number): string {
  const at = parseTime(value);
  if (Number.isNaN(at)) {
    return "";
  }
  return at >= getMidnight(now) ? formatTimeAgo(at, now) : formatTime(at);
}
