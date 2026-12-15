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

import { use, useEffect, useState } from "react";

import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import {
  Avatar,
  Box,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import { Link as RouterLink } from "react-router";

import { useAppBarBackRequest } from "@iap/frontend-commons/appBarSlot";
import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import { SESSION_INFO_URL } from "@iap/frontend-commons/reLogin";
import { readJson } from "@iap/frontend-commons/requestFailure";
import { TOUCH_TARGET } from "@iap/frontend-commons/touchTarget";
import { initialsOf } from "@iap/frontend-commons/words";
import { getActivePersona, setActivePersona, setHeldPrincipals, STORE_KEY as PERSONA_KEY } from "@iap/ui-extension/personas";
import { currentValue, readProfile } from "@iap/user-profiles/profileApi";

import PersonaSwitcher from "./PersonaSwitcher";

// Sling's user manager, which serves a user's properties as JSON
const userInfoUrl = (userId: string) => `/system/userManager/user/${encodeURIComponent(userId)}.json`;
// Sling's logout endpoint. Loading it ends the session.
const LOGOUT_URL = "/system/sling/logout";
// Where the identity at the top of the menu leads: the person's own profile and settings
const PROFILE_URL = "/profile";

// The user's full name: their `displayName`, or else their first and last names, from
// `firstname` or `givenName` and `lastname` or `familyName`. Empty if none is set.
const fullNameOf = (user: Record<string, unknown>): string =>
  ((user.displayName as string | undefined) ?? "").trim()
  || [ user.firstname ?? user.givenName, user.lastname ?? user.familyName ]
    .filter(Boolean).join(" ").trim();

interface AccountSectionProps {
  userName: string;
  fullName: string;
  // Closes the menu the section is in
  onChoose: () => void;
}

// The account's lines of a menu: the username, and the full name where it differs, as the link to the user's
// profile, then the PersonaSwitcher and a link to sign out. While a back arrow takes the logo's place in the app bar,
// a link to the landing page comes before signing out.
function AccountSection({ userName, fullName, onChoose }: AccountSectionProps) {
  const back = useAppBarBackRequest();
  return (
    <>
      { /* The identity is the way into the profile rather than a caption above it: the name is
           what a person looks for when they want their own settings, so it is the thing that has
           to be clickable. A router link, not an href, so the shell is not torn down and rebuilt
           for a page the app already has. */ }
      <MenuItem component={RouterLink} to={PROFILE_URL} onClick={onChoose} sx={{ py: 1 }}>
        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography variant="subtitle2">{userName}</Typography>
          {fullName && fullName !== userName && (
            <Typography variant="description">{fullName}</Typography>
          )}
          <Typography variant="caption">Profile and settings</Typography>
        </Box>
        <ChevronRightIcon fontSize="small" sx={{ ml: 2, color: "text.secondary" }} />
      </MenuItem>
      <Divider sx={{ mb: 1 }} />
      <PersonaSwitcher onChoose={onChoose} />
      { back && (
        <MenuItem component={RouterLink} to="/" onClick={onChoose}>
          <ListItemIcon><HomeOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText>Home</ListItemText>
        </MenuItem>
      )}
      <MenuItem component="a" href={LOGOUT_URL}>
        <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Sign out</ListItemText>
      </MenuItem>
    </>
  );
}

interface CurrentUser {
  userName: string;
  fullName: string;
}

// The `window` property that holds the current user once known. The app bar mounts its entries again when it
// crosses its breakpoint, and the new avatar shows at once.
export const STORE_KEY = "__iapCurrentUser";

const holder = () => window as unknown as Record<string, CurrentUser | undefined>;

// The username from the session, and the full name from the user's properties. Without the properties, the menu
// shows only the username.
async function loadCurrentUser(): Promise<CurrentUser> {
  const session = await fetch(SESSION_INFO_URL);
  if (!session.ok) {
    throw new Error(`Failed to load session info: ${session.status}`);
  }
  const userName = (await readJson<{ userID?: string }>(session)).userID ?? "";
  if (!userName) {
    return { userName, fullName: "" };
  }
  const [ properties ] = await Promise.all([
    fetch(userInfoUrl(userName))
      .then(response => response.ok ? readJson<Record<string, unknown>>(response) : {})
      .catch(() => ({})),
    // Without a profile, the user is offered the personas that need no principal
    adoptProfile().catch(() => setHeldPrincipals([])),
  ]);
  return { userName, fullName: fullNameOf(properties) };
}

// Takes from the user's profile the principals they hold, which decide the personas they are offered, and the
// persona they start in, unless one was chosen on this page already
async function adoptProfile(): Promise<void> {
  const profile = await readProfile(fetch);
  const field = profile.fields.find(one => one.name === "persona");
  const preferred = field ? currentValue(field) : "";
  const chosen = (window as unknown as Record<string, { active?: string } | undefined>)[PERSONA_KEY]?.active;
  setHeldPrincipals(profile.principals);
  if (!chosen && preferred && preferred !== getActivePersona()) {
    setActivePersona(preferred);
  }
}

// The current user, read from Sling once per page. Undefined until it is known.
function useCurrentUser(): CurrentUser | undefined {
  const [ user, setUser ] = useState(() => holder()[STORE_KEY]);

  useEffect(() => {
    if (user) {
      return;
    }
    loadCurrentUser()
      .then(loaded => {
        if (loaded.userName) {
          holder()[STORE_KEY] = loaded;
        }
        setUser(loaded);
      })
      .catch((err: unknown) => console.error("Something went wrong identifying the current user", err));
  }, [ user ]);

  return user;
}

// The current user's avatar, with the initials of their full name, or of their username without
// one. It opens a menu with the account's lines. In the compact app bar's menu, the lines come after the other
// entries, and there is no avatar. Nothing is rendered until the user is known.
function UserMenu() {
  const menu = use(ActionsMenuContext);
  const [ anchor, setAnchor ] = useState<HTMLElement | null>(null);
  const user = useCurrentUser();

  if (!user?.userName) {
    return null;
  }
  const { userName, fullName } = user;

  if (menu) {
    return (
      <>
        <Divider />
        <AccountSection userName={userName} fullName={fullName} onChoose={menu.close} />
      </>
    );
  }
  return (
    <>
      <Tooltip title={userName}>
        <IconButton
          aria-label={`Account: ${userName}`}
          onClick={event => setAnchor(event.currentTarget)}
          size="small"
          sx={TOUCH_TARGET}
        >
          <Avatar sx={{ width: 32, height: 32, bgcolor: "primary.main", fontSize: "0.8125rem" }}>
            {initialsOf(fullName || userName.replace(/[._-]+/g, " "))}
          </Avatar>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <AccountSection userName={userName} fullName={fullName} onChoose={() => setAnchor(null)} />
      </Menu>
    </>
  );
}

export default UserMenu;
