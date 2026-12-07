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

import { useCallback, useRef, useState } from "react";

import { backgroundFetch, useBackgroundPoll } from "@iap/frontend-commons/backgroundPoll";
import { fetchEntityPage } from "@iap/frontend-commons/entityGrid/pagination";
import { type AuthenticatedFetch, useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { RequestError } from "@iap/frontend-commons/requestFailure";
import { askToNotify, notificationsAllowed, notify } from "@iap/frontend-commons/systemNotifications";

import {
  markReadUrl,
  type Notification,
  NOTIFICATIONS_PATH,
  READ,
  parseNotification,
  RECIPIENT,
  SHOWN,
} from "./notificationsModel";

// The requests of the notification bell: what it asks for, how often, and how it marks
// notifications read.

// How often the bell asks again, so that a page left open does not show a stale count
const REFRESH_MILLIS = 60_000;

/** The heading of the browser notification announcing a new notification. */
const ANNOUNCEMENT_TITLE = "New notification";

/** How many notifications to ask for. The dropdown shows fewer. */
const LIMIT = 100;

/**
 * The current user's notifications, newest first. It asks for the caller's own by name, as well as
 * reading them on the caller's session. Access control does not apply to an administrator, whose
 * dropdown would otherwise list, and mark read, everybody's notifications.
 */
const list = async (fetchUtil: AuthenticatedFetch): Promise<Notification[]> => {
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

/** Marks one notification as read, or rejects with the HTTP status of the refusal. */
const mark = async (fetchUtil: AuthenticatedFetch, notification: Notification): Promise<void> => {
  const response = await fetchUtil(markReadUrl(notification), { method: "POST" });
  if (!response.ok) {
    throw new RequestError(response.status);
  }
};

/** Marks as read the unread notifications the dropdown shows. Nothing can mark one unread again. */
const markShownRead = async (fetchUtil: AuthenticatedFetch, recent: Notification[]): Promise<void> => {
  await Promise.all(recent.slice(0, SHOWN).filter(notification => !notification.read)
    .map(notification => mark(fetchUtil, notification)));
};

export interface NotificationsFeed {
  /** The current user's notifications, newest first. */
  notifications: Notification[];
  /** How many of their notifications are unread, including those not in the list. */
  unreadCount: number;
  /** Whether the list failed to load when it was last opened. The next load that succeeds clears it. */
  failed: boolean;
  /** Loads the list again, then marks as read the unread ones the dropdown shows. Never rejects. */
  read: () => Promise<void>;
  /** Marks notifications read, at once in the list, then on the server. Never rejects. */
  readThese: (chosen: Notification[]) => Promise<void>;
}

/**
 * The current user's notifications and unread count, asked for again every minute.
 *
 * The asking is a background poll, which does not keep the session alive. Once the user lets the
 * browser show notifications, it goes on while the page is hidden, and announces each new unread
 * notification there. Until then, it waits while the page is hidden. Opening the list asks for that
 * permission, since a browser asks only in answer to a click.
 *
 * Opening the list marks as read the unread notifications it shows. `read` does both in one call,
 * so that the count and the list cannot disagree.
 *
 * @returns the notifications, the unread count, whether loading failed, and `read`
 */
export function useNotifications(): NotificationsFeed {
  const doFetch = useAuthenticatedFetch();
  const [ notifications, setNotifications ] = useState<Notification[]>([]);
  const [ unreadCount, setUnreadCount ] = useState(0);
  const [ failed, setFailed ] = useState(false);
  const [ announcing, setAnnouncing ] = useState(notificationsAllowed);
  // The notifications already listed, which are not news; null before the first load
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async (fetchUtil: AuthenticatedFetch): Promise<Notification[]> => {
    const [ recent, unread ] = await Promise.all([ list(fetchUtil), countUnread(fetchUtil) ]);
    setNotifications(recent);
    setUnreadCount(unread);
    setFailed(false);
    known.current = new Set(recent.map(notification => notification.path));
    return recent;
  }, []);

  const poll = useCallback(async (): Promise<void> => {
    const before = known.current;
    const recent = await load(backgroundFetch);
    if (announcing && before) {
      recent.filter(notification => !notification.read && !before.has(notification.path))
        .forEach(notification => notify(ANNOUNCEMENT_TITLE, notification.message, notification.path));
    }
  }, [ load, announcing ]);

  useBackgroundPoll(poll, REFRESH_MILLIS, announcing);

  const read = useCallback(async (): Promise<void> => {
    void askToNotify().then(setAnnouncing);
    let recent: Notification[];
    try {
      recent = await load(doFetch);
    } catch {
      // The dropdown says the list could not be loaded, instead of looking empty
      setFailed(true);
      return;
    }
    // The list loaded, so a failure from here on leaves it on screen
    await markShownRead(doFetch, recent).catch(() => undefined);
    // A count that cannot be loaded keeps its last value until the next try
    await countUnread(doFetch).then(setUnreadCount, () => undefined);
  }, [ doFetch, load ]);

  const readThese = useCallback(async (chosen: Notification[]): Promise<void> => {
    const unread = chosen.filter(one => !one.read);
    if (unread.length === 0) {
      return;
    }
    // Read on screen at once; a mark the server refuses shows again as unread at the next reading
    const paths = new Set(unread.map(one => one.path));
    setNotifications(current => current.map(one => (paths.has(one.path) ? { ...one, read: true } : one)));
    setUnreadCount(count => Math.max(0, count - unread.length));
    await Promise.all(unread.map(one => mark(doFetch, one).catch(() => undefined)));
    // The server's own count, which may hold unread ones the list does not show
    await countUnread(doFetch).then(setUnreadCount, () => undefined);
  }, [ doFetch ]);

  return { notifications, unreadCount, failed, read, readThese };
}
