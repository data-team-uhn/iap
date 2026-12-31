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

import { use, useState } from "react";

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

import { useIsAppBarBackShown } from "@iap/frontend-commons/appBarSlot";
import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import { TOUCH_TARGET } from "@iap/frontend-commons/touchTarget";

import PersonaSwitcher from "./PersonaSwitcher";
import { useCurrentUser, type CurrentUser } from "./useCurrentUser";

// Sling's logout endpoint. Loading it ends the session.
const LOGOUT_URL = "/system/sling/logout";

// The first letters of a name's first and last words, in upper case. Empty for a blank name.
const initialsOf = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "";
  }
  const initials = words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "");
  return initials.toUpperCase();
};

interface AccountSectionProps {
  user: CurrentUser;
  // Closes the menu the section is in
  onChoose: () => void;
}

// The account's lines of a menu: the username, and the full name where it differs, then the PersonaSwitcher and a
// link to sign out. While a back arrow takes the logo's place in the app bar, a link to the landing page comes before
// signing out.
function AccountSection({ user, onChoose }: AccountSectionProps) {
  const { userName, fullName } = user;
  const back = useIsAppBarBackShown();
  return (
    <>
      <Box sx={{ px: 2, py: 1 }}>
        <Typography variant="subtitle2">{userName}</Typography>
        {fullName && fullName !== userName && (
          <Typography variant="description">{fullName}</Typography>
        )}
      </Box>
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

// The current user's avatar, with the initials of their full name, or of their username without
// one. It opens a menu with the account's lines. In the compact app bar's menu, the lines come after the other
// entries, and there is no avatar. Nothing is rendered until the user is known.
function UserMenu() {
  const menu = use(ActionsMenuContext);
  const [ anchor, setAnchor ] = useState<HTMLElement | null>(null);
  const user = useCurrentUser();

  if (!user) {
    return null;
  }
  const { userName, fullName } = user;

  if (menu) {
    return (
      <>
        <Divider />
        <AccountSection user={user} onChoose={menu.close} />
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
          <Avatar sx={{ width: 24, height: 24, bgcolor: "primary.main", fontSize: "0.75rem" }}>
            {initialsOf(fullName || userName)}
          </Avatar>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <AccountSection user={user} onChoose={() => setAnchor(null)} />
      </Menu>
    </>
  );
}

export default UserMenu;
