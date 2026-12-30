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

import { formatDate, formatTimeAgo, getDayHeading } from "@iap/frontend-commons/dates";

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

describe("formatTimeAgo", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const before = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

  it("says how long ago in the words of a feed", () => {
    expect(formatTimeAgo(before(0), now)).toBe("just now");
    expect(formatTimeAgo(before(5), now)).toBe("5 minutes ago");
    expect(formatTimeAgo(before(180), now)).toBe("3 hours ago");
    expect(formatTimeAgo(before(26 * 60), now)).toBe("yesterday");
    expect(formatTimeAgo(before(4 * 24 * 60), now)).toBe("4 days ago");
  });

  it("counts whole hours, rather than rounding up", () => {
    expect(formatTimeAgo(before(23 * 60 + 30), now)).toBe("23 hours ago");
  });

  it("gives the date of what came more than a week ago", () => {
    expect(formatTimeAgo(before(10 * 24 * 60), now)).toBe(new Date(now - 10 * 24 * 60 * 60_000).toLocaleDateString());
  });

  it("says nothing of a time it cannot read", () => {
    expect(formatTimeAgo(undefined, now)).toBe("");
    expect(formatTimeAgo("not a date", now)).toBe("");
  });
});

describe("getDayHeading", () => {
  // Noon on a Wednesday, by the reader's calendar
  const now = new Date(2026, 11, 9, 12, 0).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).toISOString();

  it("groups by the reader's calendar days", () => {
    expect(getDayHeading(at(9, 0), now)).toBe("Today");
    expect(getDayHeading(at(8, 23), now)).toBe("Yesterday");
    expect(getDayHeading(at(8, 0), now)).toBe("Yesterday");
    expect(getDayHeading(at(4, 9), now)).toBe("Earlier this week");
    expect(getDayHeading(at(3, 0), now)).toBe("Earlier this week");
    expect(getDayHeading(at(2, 23), now)).toBe("Earlier");
  });

  it("counts calendar days across a change of clocks", () => {
    // The clocks go back in the night to 1 November 2026 in North America, a 25-hour day
    const monday = new Date(2026, 10, 2, 0, 30).getTime();
    expect(getDayHeading(new Date(2026, 9, 31, 0, 15).toISOString(), monday)).toBe("Earlier this week");
    expect(getDayHeading(new Date(2026, 10, 1, 0, 15).toISOString(), monday)).toBe("Yesterday");
  });

  it("counts a time it cannot read as earlier", () => {
    expect(getDayHeading(undefined, now)).toBe("Earlier");
    expect(getDayHeading("not a date", now)).toBe("Earlier");
  });
});
