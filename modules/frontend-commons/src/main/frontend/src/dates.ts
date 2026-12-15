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

// How long before `now` a moment was: "just now", "5 minutes ago", "3 hours ago", "yesterday", "4 days ago", or else
// its day, as formatDay words it. The value is an ISO 8601 string, and one that is not a date gives an empty string.
export function howLongAgo(value: string | undefined, now: number): string {
  const at = value ? Date.parse(value) : NaN;
  if (Number.isNaN(at)) {
    return "";
  }
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  const words = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return words.format(-minutes, "minute");
  }
  if (minutes < 24 * 60) {
    return words.format(-Math.round(minutes / 60), "hour");
  }
  const days = Math.round(minutes / (24 * 60));
  if (days < 7) {
    return words.format(-days, "day");
  }
  return formatDay(at, now);
}

// The day of a moment, such as "Dec 4", with the year when it is not the one of `now`. Both are in milliseconds.
export function formatDay(at: number, now: number): string {
  const day = new Date(at);
  return day.toLocaleDateString("en", { month: "short", day: "numeric",
    year: day.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
}

// The time of day of a moment, such as "4:12 PM", for where its day is said already
export const formatTime = (at: number): string =>
  new Date(at).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
