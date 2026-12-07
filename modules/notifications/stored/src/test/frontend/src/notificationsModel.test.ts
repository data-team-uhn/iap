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

import { dayOf, howLongAgo, markReadUrl, parseNotification } from "@iap/stored-notifications/notificationsModel";

describe("parseNotification", () => {
  it("reads what a row says", () => {
    expect(parseNotification({
      "@path": "/Notifications/me/aa/bb/cc/one",
      message: "Your request was approved",
      read: false,
      subject: "/Submissions/by-id/x",
      "jcr:created": "2026-09-08T10:00:00.000-04:00",
      headline: "It was approved",
      subjectTitle: "A long weekend",
      tone: "positive",
      by: "HR",
    })).toStrictEqual({
      path: "/Notifications/me/aa/bb/cc/one",
      message: "Your request was approved",
      read: false,
      subject: "/Submissions/by-id/x",
      created: "2026-09-08T10:00:00.000-04:00",
      headline: "It was approved",
      subjectTitle: "A long weekend",
      tone: "positive",
      by: "HR",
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
    expect(howLongAgo(before(10 * 24 * 60), now)).toBe(new Date(now - 10 * 24 * 60 * 60_000).toLocaleDateString());
  });

  it("says nothing of a time it cannot read", () => {
    expect(howLongAgo(undefined, now)).toBe("");
    expect(howLongAgo("not a date", now)).toBe("");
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
    expect(dayOf(at(4, 9), now)).toBe("Earlier this week");
    expect(dayOf(at(2, 9), now)).toBe("Earlier");
  });

  it("counts a time it cannot read as earlier", () => {
    expect(dayOf(undefined, now)).toBe("Earlier");
    expect(dayOf("not a date", now)).toBe("Earlier");
  });
});
