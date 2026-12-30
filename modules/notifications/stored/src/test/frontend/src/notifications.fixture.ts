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

import { type FetchMock, jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import { MARK_ALL_READ_URL } from "@iap/stored-notifications/notificationsModel";
import { STORE_KEYS } from "@iap/stored-notifications/useNotifications";

// A stand-in for the notifications server, and what the tests of the bell and the widget share.

/** Noon on a Wednesday, by the reader's calendar: the tests' now. */
export const NOW = new Date(2026, 11, 9, 12, 0).getTime();

/** One row as the pagination servlet serializes it. */
export type Row = Record<string, unknown>;

/** A row stored `hoursAgo` hours before NOW. The read marker may come as the string "true". */
export const row = (name: string, read: boolean | string = false, hoursAgo = 1, extras: Row = {}): Row => ({
  "@path": `/Notifications/me/aa/bb/cc/${name}`,
  "@name": name,
  message: `Something happened to ${name}`,
  read,
  subject: `/Submissions/${name}`,
  "jcr:created": new Date(NOW - hoursAgo * 3_600_000).toISOString(),
  ...extras,
});

const isUnread = (one: Row) => one.read !== true && one.read !== "true";

const page = (rows: Row[], totalrows: number) =>
  jsonResponse({ rows, offset: 0, limit: 100, returnedrows: rows.length, totalrows, totalIsApproximate: false });

interface ServerOptions {
  // How many are unread, when the server holds more than the rows listed
  unread?: number;
  // Answers every request to mark notifications read with a 500
  refuseMarks?: boolean;
}

/**
 * Answers the list, the unread count and the read markers from `rows`, as the server would. Marking
 * changes the rows, so that the answers after it agree.
 */
export function serveNotifications(rows: Row[], { unread, refuseMarks = false }: ServerOptions = {}): FetchMock {
  let unlisted = unread === undefined ? 0 : unread - rows.filter(isUnread).length;
  return stubFetch(({ url }) => {
    if (url.includes("fieldName=read")) {
      return page([], rows.filter(isUnread).length + unlisted);
    }
    if (url.startsWith("/Notifications.paginate.json")) {
      return page(rows, rows.length);
    }
    if (url !== MARK_ALL_READ_URL && !url.endsWith(".markRead.json")) {
      return undefined;
    }
    if (refuseMarks) {
      return jsonResponse({ status: "error" }, 500);
    }
    if (url === MARK_ALL_READ_URL) {
      unlisted = 0;
    }
    rows.filter(one => url === MARK_ALL_READ_URL || url === `${String(one["@path"])}.markRead.json`)
      .forEach(one => {
        one.read = true;
      });
    return jsonResponse({ status: "ok" });
  });
}

/** A server that is out of reach. */
export const serveNothing = (): FetchMock => stubFetch(() => Promise.reject(new Error("offline")));

/**
 * Holds back the answers to the requests `isHeld` picks. Each is answered as the server stood when it
 * was sent, once released.
 *
 * @returns what releases them
 */
export function holdRequests(fetchMock: FetchMock, isHeld: (url: string) => boolean): () => void {
  let release: () => void = () => undefined;
  const released = new Promise<void>(resolve => {
    release = resolve;
  });
  const serve = fetchMock.getMockImplementation() ?? (() => Promise.reject(new Error("No server")));
  fetchMock.mockImplementation((url: string, init?: RequestInit) => (isHeld(url)
    ? Promise.all([ serve(url, init), released ]).then(([ response ]) => response)
    : serve(url, init)));
  return release;
}

/** The URLs the page posted to, to mark notifications read. */
export const markRequests = (fetchMock: FetchMock): string[] => fetchMock.mock.calls.map(([ url ]) => url)
  .filter(url => url === MARK_ALL_READ_URL || url.endsWith(".markRead.json"));

/** The list requests the page sent, without those for the unread count. */
export const listRequests = (fetchMock: FetchMock): string[] => fetchMock.mock.calls.map(([ url ]) => url)
  .filter(url => url.startsWith("/Notifications.paginate.json") && !url.includes("fieldName=read"));

/** Forgets the notifications the page holds. They live on `window`, so they outlive a test. */
export const forgetNotifications = (): void => {
  STORE_KEYS.forEach(key => Reflect.deleteProperty(window, key));
};
