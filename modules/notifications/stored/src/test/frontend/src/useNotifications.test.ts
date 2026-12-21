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

import { act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router";

import { BACKGROUND_HEADER } from "@iap/frontend-commons/backgroundPoll";
import { type FetchMock } from "@iap/frontend-commons/fetch.fixture";
import { FakeNotification, installNotifications } from "@iap/frontend-commons/systemNotifications.fixture";
import { parseNotification } from "@iap/stored-notifications/notificationsModel";
import {
  useNotificationAnnouncements, useNotifications, useOpenNotification,
} from "@iap/stored-notifications/useNotifications";

import {
  forgetNotifications, holdRequests, listRequests, markRequests, row, serveNothing, serveNotifications,
} from "./notifications.fixture";

// Lets the requests sent so far, and what follows them, finish
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

const nextMinute = () => act(() => vi.advanceTimersByTimeAsync(60_000));

// The feed, and what opens a notification, as one component holds them
const renderFeed = () => renderHook(() => ({ feed: useNotifications(), open: useOpenNotification() }),
  { wrapper: MemoryRouter });

describe("useNotifications", () => {
  beforeEach(() => {
    forgetNotifications();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("polls in the background, so that a page left open does not keep the session alive", async () => {
    const server = serveNotifications([ row("one") ]);
    const { result } = renderFeed();
    await settle();

    expect(result.current.feed.unreadCount).toBe(1);
    expect(result.current.feed.notifications).toHaveLength(1);
    expect(server.mock.calls.every(([ , init ]) => new Headers(init?.headers).get(BACKGROUND_HEADER) === "1"))
      .toBe(true);
  });

  it("asks once for the whole page, however many read the notifications, and again every minute", async () => {
    const server = serveNotifications([ row("one") ]);
    renderFeed();
    renderFeed();
    await settle();
    expect(listRequests(server)).toHaveLength(1);

    await nextMinute();

    expect(listRequests(server)).toHaveLength(2);
  });

  it("says the list has not loaded yet", () => {
    serveNotifications([]);

    const { result } = renderFeed();

    expect(result.current.feed.notifications).toBeUndefined();
  });

  it("shows a notification read as soon as it is opened", async () => {
    const server = serveNotifications([ row("one"), row("two") ]);
    const { result } = renderFeed();
    await settle();
    const release = holdRequests(server, url => url.endsWith(".markRead.json"));

    act(() => result.current.open(parseNotification(row("one"))));

    expect(result.current.feed.notifications?.map(one => one.read)).toEqual([ true, false ]);
    expect(result.current.feed.unreadCount).toBe(1);
    release();
    await settle();
    expect(result.current.feed.unreadCount).toBe(1);
  });

  it("shows a notification unread again when the server refuses to mark it", async () => {
    serveNotifications([ row("one") ], { refuseMarks: true });
    const { result } = renderFeed();
    await settle();

    act(() => result.current.open(parseNotification(row("one"))));
    await settle();

    expect(result.current.feed.notifications?.[0].read).toBe(false);
    expect(result.current.feed.unreadCount).toBe(1);
  });

  it("does not mark again what is read already", async () => {
    const server = serveNotifications([ row("one", true) ]);
    const { result } = renderFeed();
    await settle();

    act(() => result.current.open(parseNotification(row("one", true))));
    await settle();

    expect(markRequests(server)).toHaveLength(0);
  });

  it("does not let a load sent before a notification was marked read show it unread again", async () => {
    const server = serveNotifications([ row("one") ]);
    const { result } = renderFeed();
    await settle();
    const release = holdRequests(server, url => url.startsWith("/Notifications.paginate.json"));
    await nextMinute();

    act(() => result.current.open(parseNotification(row("one"))));
    await settle();
    release();
    await settle();

    expect(result.current.feed.notifications?.[0].read).toBe(true);
    expect(result.current.feed.unreadCount).toBe(0);
  });

  it("marks them all read in one request, the unlisted ones too", async () => {
    const server = serveNotifications([ row("one"), row("two") ], { unread: 120 });
    const { result } = renderFeed();
    await settle();
    expect(result.current.feed.unreadCount).toBe(120);

    await act(() => result.current.feed.markAllRead());

    expect(markRequests(server)).toEqual([ "/Notifications.markAllRead.json" ]);
    expect(result.current.feed.notifications?.every(one => one.read)).toBe(true);
    expect(result.current.feed.unreadCount).toBe(0);
  });

  it("shows them unread again when the server refuses to mark them all", async () => {
    serveNotifications([ row("one"), row("two", true) ], { unread: 5, refuseMarks: true });
    const { result } = renderFeed();
    await settle();

    await act(() => result.current.feed.markAllRead());

    expect(result.current.feed.notifications?.map(one => one.read)).toEqual([ false, true ]);
    expect(result.current.feed.unreadCount).toBe(5);
  });

  it("says the list could not be loaded when the first load fails, until one succeeds", async () => {
    serveNothing();
    const { result } = renderFeed();
    await settle();
    expect(result.current.feed.failed).toBe(true);

    serveNotifications([ row("one") ]);
    await nextMinute();

    expect(result.current.feed.failed).toBe(false);
    expect(result.current.feed.notifications).toHaveLength(1);
  });

  it("keeps the list it has when a later load fails, whoever asked", async () => {
    serveNotifications([ row("one") ]);
    const { result } = renderFeed();
    await settle();

    serveNothing();
    await nextMinute();
    await act(() => result.current.feed.reload());

    expect(result.current.feed.failed).toBe(false);
    expect(result.current.feed.notifications).toHaveLength(1);
  });
});

describe("useNotificationAnnouncements", () => {
  let server: FetchMock;
  const announcer = (listShown = false) => renderHook(shown => useNotificationAnnouncements(shown),
    { initialProps: listShown });

  beforeEach(() => {
    forgetNotifications();
    vi.useFakeTimers();
    server = serveNotifications([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("announces each new unread notification once the user allowed it", async () => {
    installNotifications("granted");
    announcer();
    await settle();

    serveNotifications([ row("one"), row("old", true) ]);
    await nextMinute();
    await nextMinute();

    expect(FakeNotification.shown.map(shown => shown.options))
      .toEqual([ { body: "Something happened to one", tag: "/Notifications/me/aa/bb/cc/one" } ]);
  });

  it("announces neither what was there when the page opened, nor what the user saw in the list", async () => {
    installNotifications("granted");
    serveNotifications([ row("one") ]);
    const { rerender } = announcer();
    await settle();

    serveNotifications([ row("later"), row("one") ]);
    rerender(true);
    await nextMinute();
    rerender(false);
    await nextMinute();

    expect(FakeNotification.shown).toHaveLength(0);
  });

  it("asks to show notifications when asked to, and announces from then on", async () => {
    installNotifications("default");
    const { result } = announcer();
    await settle();

    await act(async () => {
      result.current();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(FakeNotification.requestPermission).toHaveBeenCalled();
    serveNotifications([ row("one") ]);
    await nextMinute();

    expect(FakeNotification.shown).toHaveLength(1);
  });

  it("announces nothing until the user allows it", async () => {
    installNotifications("default");
    announcer();
    await settle();

    serveNotifications([ row("one") ]);
    await nextMinute();

    expect(FakeNotification.shown).toHaveLength(0);
    expect(listRequests(server)).toHaveLength(1);
  });
});
