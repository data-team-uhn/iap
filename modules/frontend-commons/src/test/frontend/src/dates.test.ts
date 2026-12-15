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

import { formatDate, formatDay, formatTime, howLongAgo } from "@iap/frontend-commons/dates";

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

describe("howLongAgo", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const before = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

  it("says how long ago in the words of a feed", () => {
    expect(howLongAgo(before(0), now)).toBe("just now");
    expect(howLongAgo(before(5), now)).toBe("5 minutes ago");
    expect(howLongAgo(before(180), now)).toBe("3 hours ago");
    expect(howLongAgo(before(26 * 60), now)).toBe("yesterday");
    expect(howLongAgo(before(4 * 24 * 60), now)).toBe("4 days ago");
  });

  it("gives the day of what came more than a week ago", () => {
    expect(howLongAgo(before(10 * 24 * 60), now)).toBe("Nov 26");
  });

  it("adds the year to a day of another year", () => {
    expect(howLongAgo(before(365 * 24 * 60), now)).toBe("Dec 6, 2025");
  });

  it("says nothing of a time it cannot read", () => {
    expect(howLongAgo(undefined, now)).toBe("");
    expect(howLongAgo("not a date", now)).toBe("");
  });
});

describe("formatDay and formatTime", () => {
  const at = new Date(2026, 11, 3, 16, 12).getTime();

  it("gives the day, with the year only when it is another one", () => {
    expect(formatDay(at, new Date(2026, 11, 9).getTime())).toBe("Dec 3");
    expect(formatDay(at, new Date(2027, 0, 1).getTime())).toBe("Dec 3, 2026");
  });

  it("gives the time of day", () => {
    // Some versions of the ICU data put a narrow space before PM
    expect(formatTime(at)).toMatch(/^4:12\sPM$/);
  });
});
