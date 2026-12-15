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

import { dayOf, groupByDay, markReadUrl, parseNotification, timeOf } from "@iap/stored-notifications/notificationsModel";

describe("parseNotification", () => {
  it("reads what a row says", () => {
    expect(parseNotification({
      "@path": "/Notifications/me/aa/bb/cc/one",
      message: "Your request was approved",
      read: false,
      subject: "/Submissions/by-id/x",
      "jcr:created": "2026-09-08T10:00:00.000-04:00",
    })).toStrictEqual({
      path: "/Notifications/me/aa/bb/cc/one",
      message: "Your request was approved",
      read: false,
      subject: "/Submissions/by-id/x",
      created: "2026-09-08T10:00:00.000-04:00",
    });
  });

  it("accepts read as a boolean or as the string the serializer may send", () => {
    expect(parseNotification({ "@path": "/n", read: true }).read).toBe(true);
    expect(parseNotification({ "@path": "/n", read: "true" }).read).toBe(true);
    expect(parseNotification({ "@path": "/n", read: false }).read).toBe(false);
    expect(parseNotification({ "@path": "/n", read: "false" }).read).toBe(false);
  });

  it("leaves out what it cannot read, rather than inventing it", () => {
    const sparse = parseNotification({ "@path": "/n" });
    expect(sparse.message).toBe("");
    expect(sparse.read).toBe(false);
    expect(sparse.subject).toBeUndefined();
    expect(sparse.created).toBeUndefined();
  });

  it("ignores values of the wrong type", () => {
    const odd = parseNotification({ "@path": "/n", message: 7, subject: [ "/a" ], "jcr:created": 0 });
    expect(odd.message).toBe("");
    expect(odd.subject).toBeUndefined();
    expect(odd.created).toBeUndefined();
  });
});

describe("markReadUrl", () => {
  it("keeps the json extension, without which Sling matches no servlet", () => {
    expect(markReadUrl({ path: "/Notifications/me/aa/bb/cc/one", message: "", read: false }))
      .toBe("/Notifications/me/aa/bb/cc/one.markRead.json");
  });
});

describe("dayOf", () => {
  // Noon on a Wednesday, by the reader's calendar
  const now = new Date(2026, 11, 9, 12, 0).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).toISOString();

  it("groups by the reader's calendar days", () => {
    expect(dayOf(at(9, 0), now)).toBe("Today");
    expect(dayOf(at(8, 23), now)).toBe("Yesterday");
    expect(dayOf(at(8, 0), now)).toBe("Yesterday");
    expect(dayOf(at(7, 23), now)).toBe("Dec 7");
    expect(dayOf("2020-06-15T12:00:00.000Z", now)).toBe("Jun 15, 2020");
  });

  it("counts the whole of a longer day as yesterday", () => {
    // Where clocks go back on 1 November 2026, that day has 25 hours
    const dayAfter = new Date(2026, 10, 2, 12, 0).getTime();
    expect(dayOf(new Date(2026, 10, 1, 0, 30).toISOString(), dayAfter)).toBe("Yesterday");
  });

  it("counts a time it cannot read as earlier", () => {
    expect(dayOf(undefined, now)).toBe("Earlier");
    expect(dayOf("not a date", now)).toBe("Earlier");
  });
});

describe("timeOf", () => {
  const now = new Date(2026, 11, 9, 12, 0).getTime();

  it("says how long ago it was today, and the time on another day", () => {
    expect(timeOf(new Date(2026, 11, 9, 9, 0).toISOString(), now)).toBe("3 hours ago");
    expect(timeOf(new Date(2026, 11, 8, 23, 30).toISOString(), now)).toMatch(/^11:30\sPM$/);
    expect(timeOf("not a date", now)).toBe("");
  });
});

describe("groupByDay", () => {
  it("keeps the days and what came on each in the order given", () => {
    const now = new Date(2026, 11, 9, 12, 0).getTime();
    const at = (path: string, day: number) => ({ path, message: path, read: true,
      created: new Date(2026, 11, day, 9, 0).toISOString() });
    const [ a, b, c, d ] = [ at("a", 9), at("b", 9), at("c", 8), at("d", 3) ];

    expect(groupByDay([ a, b, c, d ], now)).toEqual([ [ "Today", [ a, b ] ], [ "Yesterday", [ c ] ], [ "Dec 3", [ d ] ] ]);
  });
});
