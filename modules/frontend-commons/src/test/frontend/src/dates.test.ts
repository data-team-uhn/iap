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

import {
  formatDate, formatDay, formatTime, formatTimeAgo, formatTimeInDay, getDayHeading, getMidnight,
} from "@iap/frontend-commons/dates";

describe("formatDate", () => {
  it("writes a date the way the reader's locale does", () => {
    const iso = "2026-08-27T09:15:30.500-05:00";

    expect(formatDate(iso)).toBe(new Date(iso).toLocaleString());
  });

  it.each([
    [ "a string that is no date", "pending" ],
    [ "an empty string", "" ],
    [ "something that is not a string", 42 ],
    [ "nothing at all", undefined ],
  ])("writes nothing for %s", (_case, value) => {
    expect(formatDate(value)).toBe("");
  });
});

// Noon on a Wednesday, by the reader's calendar
const NOW = new Date(2026, 11, 9, 12, 0).getTime();
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

describe("formatTimeAgo", () => {
  it("says how long ago in minutes or hours", () => {
    expect(formatTimeAgo(NOW, NOW)).toBe("just now");
    expect(formatTimeAgo(at(9, 11, 55), NOW)).toBe("5 minutes ago");
    expect(formatTimeAgo(at(9, 9, 0), NOW)).toBe("3 hours ago");
  });

  it("counts only whole hours", () => {
    expect(formatTimeAgo(at(9, 9, 31), NOW)).toBe("2 hours ago");
    expect(formatTimeAgo(at(9, 0, 1), NOW)).toBe("11 hours ago");
  });

  it("says just now of a moment a clock ahead put after now", () => {
    expect(formatTimeAgo(NOW + 60_000, NOW)).toBe("just now");
  });
});

describe("formatDay", () => {
  it("gives the day in the reader's locale, with the year only when it is another one", () => {
    const day = new Date(at(3, 16));
    const words = { month: "short", day: "numeric" } as const;

    expect(formatDay(day.getTime(), NOW)).toBe(day.toLocaleDateString(undefined, words));
    expect(formatDay(day.getTime(), new Date(2027, 0, 1).getTime()))
      .toBe(day.toLocaleDateString(undefined, { ...words, year: "numeric" }));
  });
});

describe("formatTime", () => {
  it("gives the time of day in the reader's locale", () => {
    const time = at(3, 16, 12);

    expect(formatTime(time)).toBe(new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
  });
});

describe("getMidnight", () => {
  it("gives the start of the day of now, or of a day before it", () => {
    expect(getMidnight(NOW)).toBe(at(9, 0));
    expect(getMidnight(NOW, 2)).toBe(at(7, 0));
  });
});

describe("getDayHeading", () => {
  const iso = (time: number) => new Date(time).toISOString();

  it("groups by the reader's calendar days", () => {
    expect(getDayHeading(iso(at(9, 0)), NOW)).toBe("Today");
    expect(getDayHeading(iso(at(8, 23)), NOW)).toBe("Yesterday");
    expect(getDayHeading(iso(at(8, 0)), NOW)).toBe("Yesterday");
    expect(getDayHeading(iso(at(7, 23)), NOW)).toBe(formatDay(at(7, 23), NOW));
  });

  it("counts the whole of a longer day as yesterday", () => {
    // Where clocks go back on 1 November 2026, that day has 25 hours
    const dayAfter = new Date(2026, 10, 2, 12, 0).getTime();
    expect(getDayHeading(new Date(2026, 10, 1, 0, 30).toISOString(), dayAfter)).toBe("Yesterday");
  });

  it("gives no heading for a time it cannot read", () => {
    expect(getDayHeading(undefined, NOW)).toBeUndefined();
    expect(getDayHeading("not a date", NOW)).toBeUndefined();
  });
});

describe("formatTimeInDay", () => {
  it("says how long ago it was today, and the time on another day", () => {
    expect(formatTimeInDay(new Date(at(9, 9)).toISOString(), NOW)).toBe("3 hours ago");
    expect(formatTimeInDay(new Date(at(8, 23, 30)).toISOString(), NOW)).toBe(formatTime(at(8, 23, 30)));
  });

  it("says nothing of a time it cannot read", () => {
    expect(formatTimeInDay(undefined, NOW)).toBe("");
    expect(formatTimeInDay("not a date", NOW)).toBe("");
  });
});
