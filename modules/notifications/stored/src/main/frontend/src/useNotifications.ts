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

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useNavigate } from "react-router";

import { backgroundFetch, useBackgroundPoll } from "@iap/frontend-commons/backgroundPoll";
import { fetchEntityPage } from "@iap/frontend-commons/entityGrid/pagination";
import { type AuthenticatedFetch, useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { RequestError } from "@iap/frontend-commons/requestFailure";
import { askToNotify, notificationsAllowed, notify } from "@iap/frontend-commons/systemNotifications";

import {
  MARK_ALL_READ_URL,
  markReadUrl,
  type Notification,
  NOTIFICATIONS_PATH,
  READ,
  parseNotification,
  RECIPIENT,
} from "./notificationsModel";

// The current user's notifications, held once for the whole page. The bell and the What's new widget
// come from different bundles, so the list, the count and the loads live on `window`, where both find
// them.

// How often the page asks again, so that a page left open does not show a stale count
const REFRESH_MILLIS = 60_000;

/** The heading of the browser notification announcing a new notification. */
const ANNOUNCEMENT_TITLE = "New notification";

/** How many notifications to ask for. */
const LIMIT = 100;

/** The `window` property that holds the store. */
export const STORE_KEY = "__iapNotifications";
const CHANGE_EVENT = "iap:notificationschange";

export interface NotificationsState {
  /** The current user's notifications, newest first; undefined until the first load. */
  notifications?: Notification[];
  /** How many of their notifications are unread, including those not in the list. */
  unreadCount: number;
  /** Whether loading failed while nothing was loaded yet. A list already loaded stays when a later load fails. */
  failed: boolean;
}

interface Store {
  state: NotificationsState;
  // The load in flight, which every caller shares
  loading?: Promise<void>;
  // When the last load answered, so that the page's several polls ask once a minute between them
  answeredAt: number;
  // Counts each change to the read markers on screen, and each answer of the server to one. A load
  // that spans a change is dropped, since the server may have answered it with the old markers.
  changes: number;
}

const holder = () => window as unknown as Record<string, Store | undefined>;

const getStore = (): Store => (holder()[STORE_KEY] ??= { state: { unreadCount: 0, failed: false },
  answeredAt: 0, changes: 0 });

const getState = (): NotificationsState => getStore().state;

function setState(store: Store, change: (state: NotificationsState) => NotificationsState): void {
  store.state = change(store.state);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

/**
 * The current user's notifications, newest first. It asks for the caller's own by name, as well as
 * reading them on the caller's session. Access control does not apply to an administrator, whose
 * feed would otherwise list, and mark read, everybody's notifications.
 */
const fetchNotifications = async (fetchUtil: AuthenticatedFetch): Promise<Notification[]> => {
  const page = await fetchEntityPage(fetchUtil, {
    homepage: NOTIFICATIONS_PATH,
    limit: LIMIT,
    sortBy: "jcr:created",
    descending: true,
    filters: [ { name: RECIPIENT, value: "@me" } ],
  });
  return page.rows.map(parseNotification);
};

/**
 * How many of the current user's notifications are unread, as the server counts them. The list
 * holds only the newest page, and an unread notification can be older than that. It asks for one
 * row and reads the total.
 */
const countUnread = async (fetchUtil: AuthenticatedFetch): Promise<number> => {
  const page = await fetchEntityPage(fetchUtil, {
    homepage: NOTIFICATIONS_PATH,
    limit: 1,
    filters: [ { name: RECIPIENT, value: "@me" }, { name: READ, value: "false" } ],
  });
  return page.totalrows;
};

/** Posts to a marking servlet, or rejects with the HTTP status of the refusal. */
const postMark = async (fetchUtil: AuthenticatedFetch, url: string): Promise<void> => {
  const response = await fetchUtil(url, { method: "POST" });
  if (!response.ok) {
    throw new RequestError(response.status);
  }
};

/** Loads the list and the count, or joins the load in flight. */
function load(fetchUtil: AuthenticatedFetch): Promise<void> {
  const store = getStore();
  store.loading ??= (async () => {
    const changes = store.changes;
    try {
      const [ notifications, unreadCount ] =
        await Promise.all([ fetchNotifications(fetchUtil), countUnread(fetchUtil) ]);
      if (store.changes === changes) {
        setState(store, () => ({ notifications, unreadCount, failed: false }));
      }
    } catch (error) {
      if (!store.state.notifications) {
        setState(store, state => ({ ...state, failed: true }));
      }
      throw error;
    } finally {
      store.answeredAt = Date.now();
      store.loading = undefined;
    }
  })();
  return store.loading;
}

/** For a poll: loads in the background, unless another poll on the page did a moment ago. */
const pollNotifications = (): Promise<void> =>
  (Date.now() - getStore().answeredAt < REFRESH_MILLIS / 2 ? Promise.resolve() : load(backgroundFetch));

/** Takes the server's own count, unless the read markers changed while it was asked for. */
async function refreshCount(store: Store, fetchUtil: AuthenticatedFetch): Promise<void> {
  const changes = store.changes;
  const unreadCount = await countUnread(fetchUtil).catch(() => undefined);
  if (unreadCount !== undefined && store.changes === changes) {
    setState(store, state => ({ ...state, unreadCount }));
  }
}

/** Sets the read marker of the listed notifications with these paths, and moves the count by as many. */
function showRead(store: Store, paths: string[], read: boolean): void {
  const chosen = new Set(paths);
  store.changes += 1;
  setState(store, state => ({
    ...state,
    notifications: state.notifications?.map(one => (chosen.has(one.path) ? { ...one, read } : one)),
    unreadCount: Math.max(0, state.unreadCount + (read ? -paths.length : paths.length)),
  }));
}

/**
 * Marks notifications read: on screen at once, then on the server. One the server refuses shows as
 * unread again. Never rejects.
 */
async function markRead(fetchUtil: AuthenticatedFetch, chosen: Notification[]): Promise<void> {
  const store = getStore();
  const wanted = new Set(chosen.map(one => one.path));
  const paths = (store.state.notifications ?? []).filter(one => wanted.has(one.path) && !one.read).map(one => one.path);
  if (paths.length === 0) {
    return;
  }
  showRead(store, paths, true);
  const results = await Promise.allSettled(paths.map(path => postMark(fetchUtil, markReadUrl(path))));
  store.changes += 1;
  const refused = paths.filter((_, index) => results[index].status === "rejected");
  if (refused.length > 0) {
    showRead(store, refused, false);
  }
  await refreshCount(store, fetchUtil);
}

/**
 * Marks all the current user's notifications read, those not listed too, in one request: on screen at
 * once, then on the server. If the server refuses, the listed ones show as unread again. Never rejects.
 */
async function markAllRead(fetchUtil: AuthenticatedFetch): Promise<void> {
  const store = getStore();
  const before = store.state;
  store.changes += 1;
  setState(store, state => ({ ...state, notifications: state.notifications?.map(one => ({ ...one, read: true })),
    unreadCount: 0 }));
  const done = await postMark(fetchUtil, MARK_ALL_READ_URL).then(() => true, () => false);
  store.changes += 1;
  if (!done) {
    const wereUnread = new Set(before.notifications?.filter(one => !one.read).map(one => one.path));
    setState(store, state => ({ ...state, unreadCount: before.unreadCount,
      notifications: state.notifications?.map(one => (wereUnread.has(one.path) ? { ...one, read: false } : one)) }));
  }
  await refreshCount(store, fetchUtil);
}

/** The notifications as the page holds them, without asking the server. */
export const useNotificationsState = (): NotificationsState => useSyncExternalStore(subscribe, getState);

export interface NotificationsFeed extends NotificationsState {
  /** Loads the list again, for when the user opens it. Never rejects. */
  reload: () => Promise<void>;
  /** Marks all the user's notifications read. Never rejects. */
  markAllRead: () => Promise<void>;
}

/**
 * The current user's notifications and unread count, asked for again every minute. The asking is a
 * background poll, which does not keep the session alive, and which waits while the page is hidden.
 *
 * @returns the notifications, the unread count, and the operations on them
 */
export function useNotifications(): NotificationsFeed {
  const doFetch = useAuthenticatedFetch();
  const state = useNotificationsState();
  useBackgroundPoll(pollNotifications, REFRESH_MILLIS, false);
  const reload = useCallback(() => load(doFetch).catch(() => undefined), [ doFetch ]);
  const markAll = useCallback(() => markAllRead(doFetch), [ doFetch ]);
  return { ...state, reload, markAllRead: markAll };
}

/**
 * Opens a notification: marks it read, and leads to what it is about, if it is about something.
 *
 * @returns what opens a notification
 */
export function useOpenNotification(): (notification: Notification) => void {
  const doFetch = useAuthenticatedFetch();
  const navigate = useNavigate();
  return useCallback((notification: Notification) => {
    void markRead(doFetch, [ notification ]);
    if (notification.subject) {
      void navigate(notification.subject);
    }
  }, [ doFetch, navigate ]);
}

/**
 * Announces each new unread notification in the browser, once the user lets it. Only the bell calls
 * it, so that each is announced once. Once allowed, the page asks for notifications while it is hidden
 * too, which is when an announcement matters most.
 *
 * @param listShown whether the user is looking at the list, which makes what it shows not news
 * @returns asks the user to let the browser show notifications; call it from a click, since browsers ask only then
 */
export function useNotificationAnnouncements(listShown: boolean): () => void {
  const [ allowed, setAllowed ] = useState(notificationsAllowed);
  const { notifications } = useNotificationsState();
  // The notifications already listed, which are not news; undefined before the first load
  const known = useRef<Set<string>>(undefined);
  useBackgroundPoll(pollNotifications, REFRESH_MILLIS, allowed);

  useEffect(() => {
    if (!notifications) {
      return;
    }
    const before = known.current;
    if (allowed && !listShown && before) {
      notifications.filter(one => !one.read && !before.has(one.path))
        .forEach(one => notify(ANNOUNCEMENT_TITLE, one.message, one.path));
    }
    known.current = new Set(notifications.map(one => one.path));
  }, [ notifications, allowed, listShown ]);

  return useCallback(() => {
    void askToNotify().then(setAllowed);
  }, []);
}
