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

import { useEffect, useState } from "react";

import { SESSION_INFO_URL } from "@iap/frontend-commons/reLogin";
import { readJson } from "@iap/frontend-commons/requestFailure";

export interface CurrentUser {
  userName: string;
  // Empty if the user's properties have none, or cannot be read
  fullName: string;
}

// The `window` property that holds the current user once known. The app bar mounts its entries again when it
// crosses its breakpoint, and the new avatar shows at once.
export const STORE_KEY = "__iapCurrentUser";

const holder = () => window as unknown as Record<string, CurrentUser | undefined>;

// Sling's user manager, which serves a user's properties as JSON
const userInfoUrl = (userId: string) => `/system/userManager/user/${encodeURIComponent(userId)}.json`;

// The user's full name: their `displayName`, or else their first and last names, from
// `firstname` or `givenName` and `lastname` or `familyName`. Empty if none is set.
const fullNameOf = (user: Record<string, unknown>): string =>
  ((user.displayName as string | undefined) ?? "").trim()
  || [ user.firstname ?? user.givenName, user.lastname ?? user.familyName ]
    .filter(Boolean).join(" ").trim();

// The username from the session, and the full name from the user's properties. Undefined if the session has no user.
async function loadCurrentUser(): Promise<CurrentUser | undefined> {
  const session = await fetch(SESSION_INFO_URL);
  if (!session.ok) {
    throw new Error(`Failed to load session info: ${session.status}`);
  }
  const { userID: userName } = await readJson<{ userID?: string }>(session);
  if (!userName) {
    return undefined;
  }
  const properties = await fetch(userInfoUrl(userName))
    .then(response => response.ok ? readJson<Record<string, unknown>>(response) : {})
    .catch(() => ({}));
  return { userName, fullName: fullNameOf(properties) };
}

// The current user, or undefined until it is known. A component mounted later starts from the user already known, and
// Sling is still asked, since somebody else may have signed in from the page meanwhile.
export function useCurrentUser(): CurrentUser | undefined {
  const [ user, setUser ] = useState(() => holder()[STORE_KEY]);

  useEffect(() => {
    loadCurrentUser()
      .then(loaded => {
        holder()[STORE_KEY] = loaded;
        setUser(loaded);
      })
      .catch((err: unknown) => console.error("Something went wrong identifying the current user", err));
  }, []);

  return user;
}
