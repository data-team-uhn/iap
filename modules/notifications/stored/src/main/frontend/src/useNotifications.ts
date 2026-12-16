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

import { useCallback, useEffect, useRef, useState } from "react";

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
} from "./notificationsModel";

// The requests of a notification feed, such as the bell's: what it asks for, how often, and how it marks
// notifications read.

// How often a feed asks again, so that a page left open does not show a stale count
const REFRESH_MILLIS = 60_000;

/** The heading of the browser notification announcing a new notification. */
const ANNOUNCEMENT_TITLE = "New notification";

/** How many notifications to ask for. */
const LIMIT = 100;

// The event telling every feed on the page that notifications were read, so that they all agree at once
const READ_EVENT = "iap-notifications-read";
interface ReadNews { paths: string[]; unreadCount: number }

/**
 * The current user's notifications, newest first. It asks for the caller's own by name, as well as
 * reading them on the caller's session. Access control does not apply to an administrator, whose
 * feed would otherwise list, and mark read, everybody's notifications.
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

export interface NotificationsFeed {
  /** The current user's notifications, newest first. */
  notifications: Notification[];
  /** How many of their notifications are unread, including those not in the list. */
  unreadCount: number;
  /** Whether the list has loaded at least once. */
  loaded: boolean;
  /** Whether the first load failed, or the load when the list was last opened. A load that succeeds clears it. */
  failed: boolean;
  /**
   * Loads the list again, for when the user opens it. An announcing feed also asks the user to let the browser show
   * notifications, which a browser does only in answer to a click. Never rejects.
   */
  reload: () => Promise<void>;
  /**
   * Marks notifications read: at once in every feed on the page, then on the server. One the server refuses to mark
   * shows as unread again at the next load. Never rejects.
   */
  readThese: (chosen: Notification[]) => Promise<void>;
}

interface NotificationsOptions {
  // Whether this feed announces new notifications in the browser. Only one feed on a page should, since each feed
  // announces every notification.
  announce?: boolean;
}

/**
 * The current user's notifications and unread count, asked for again every minute.
 *
 * The asking is a background poll, which does not keep the session alive. Once the user lets the
 * browser show notifications, an announcing feed goes on while the page is hidden, and announces each
 * new unread notification there. Until then, it waits while the page is hidden.
 *
 * @param options whether the feed announces new notifications; it does by default
 * @returns the notifications, the unread count, whether they loaded, and the operations on them
 */
export function useNotifications({ announce = true }: NotificationsOptions = {}): NotificationsFeed {
  const doFetch = useAuthenticatedFetch();
  const [ notifications, setNotifications ] = useState<Notification[]>([]);
  const [ unreadCount, setUnreadCount ] = useState(0);
  const [ loaded, setLoaded ] = useState(false);
  const [ failed, setFailed ] = useState(false);
  const [ allowed, setAllowed ] = useState(notificationsAllowed);
  const announcing = announce && allowed;
  // The notifications already listed, which are not news; null before the first load
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async (fetchUtil: AuthenticatedFetch): Promise<Notification[]> => {
    const [ recent, unread ] = await Promise.all([ list(fetchUtil), countUnread(fetchUtil) ]);
    setNotifications(recent);
    setUnreadCount(unread);
    setLoaded(true);
    setFailed(false);
    known.current = new Set(recent.map(notification => notification.path));
    return recent;
  }, []);

  const poll = useCallback(async (): Promise<void> => {
    const before = known.current;
    const recent = await load(backgroundFetch).catch((error: unknown) => {
      // A list already on screen stays there
      if (!before) {
        setFailed(true);
      }
      throw error;
    });
    if (announcing && before) {
      recent.filter(notification => !notification.read && !before.has(notification.path))
        .forEach(notification => notify(ANNOUNCEMENT_TITLE, notification.message, notification.path));
    }
  }, [ load, announcing ]);

  useBackgroundPoll(poll, REFRESH_MILLIS, announcing);

  useEffect(() => {
    const heard = (event: Event) => {
      const { paths, unreadCount: count } = (event as CustomEvent<ReadNews>).detail;
      const read = new Set(paths);
      setNotifications(current => current.map(one => (read.has(one.path) ? { ...one, read: true } : one)));
      setUnreadCount(count);
    };
    window.addEventListener(READ_EVENT, heard);
    return () => window.removeEventListener(READ_EVENT, heard);
  }, []);

  const reload = useCallback(async (): Promise<void> => {
    if (announce) {
      void askToNotify().then(setAllowed);
    }
    // The list says it could not be loaded, instead of looking empty
    await load(doFetch).catch(() => setFailed(true));
  }, [ announce, doFetch, load ]);

  const readThese = useCallback(async (chosen: Notification[]): Promise<void> => {
    const unread = chosen.filter(one => !one.read);
    if (unread.length === 0) {
      return;
    }
    const paths = unread.map(one => one.path);
    const tell = (count: number) => window.dispatchEvent(new CustomEvent<ReadNews>(READ_EVENT,
      { detail: { paths, unreadCount: count } }));
    tell(Math.max(0, unreadCount - unread.length));
    await Promise.all(unread.map(one => mark(doFetch, one).catch(() => undefined)));
    // The server's own count, which may hold unread ones the list does not show
    await countUnread(doFetch).then(tell, () => undefined);
  }, [ doFetch, unreadCount ]);

  return { notifications, unreadCount, loaded, failed, reload, readThese };
}
