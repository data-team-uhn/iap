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

import { Box, Button, MenuItem, MenuList } from "@mui/material";
import { matchPath, NavLink, useLocation } from "react-router";

import { useIsAppBarNavShown } from "@iap/frontend-commons/appBarSlot";
import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import { type Extension } from "@iap/ui-extension/ExtensionList";
import { loadExtensions } from "@iap/ui-extension/extensionManager";

// Whether a link to `url` is the current page, or a page below it. The landing page `/` matches only itself.
const isCurrent = (url: string, pathname: string) => matchPath({ path: url, end: url === "/" }, pathname) !== null;

// The app bar's navigation: a link for each extension on the `iap/appBar/nav` point, with its label in `ext:name` and
// its path in `ext:targetURL`. In the compact bar's menu they are its first lines, followed by a rule. A page may hide
// them with `useAppBarNavHidden`.
function AppBarNav() {
  const shown = useIsAppBarNavShown();
  const menu = use(ActionsMenuContext);
  const { pathname } = useLocation();
  const [ links, setLinks ] = useState<Extension[]>([]);

  useEffect(() => {
    loadExtensions("AppBarNav")
      .then(extensions => setLinks(extensions))
      .catch((err: unknown) => console.error("Something went wrong loading the app bar navigation", err));
  }, []);

  if (!shown || links.length === 0) {
    return null;
  }
  const target = (link: Extension) => (link["ext:targetURL"] as string | undefined) ?? "/";
  const label = (link: Extension) => (link["ext:name"] as string | undefined) ?? target(link);

  if (menu) {
    return (
      <MenuList
        role="group"
        aria-label="Navigation"
        disablePadding
        // A rule spaced as a Divider in a menu is
        sx={{ borderBlockEnd: "1px solid", borderColor: "divider", pb: 1, mb: 1 }}
      >
        { links.map(link => (
          <MenuItem
            key={target(link)}
            component={NavLink}
            to={target(link)}
            selected={isCurrent(target(link), pathname)}
            onClick={menu.close}
          >
            {label(link)}
          </MenuItem>
        )) }
      </MenuList>
    );
  }
  return (
    <Box component="nav" aria-label="Navigation" sx={{ display: "flex", gap: 0.5, flex: "none", ml: 2 }}>
      { links.map(link => (
        <Button
          key={target(link)}
          component={NavLink}
          to={target(link)}
          end={target(link) === "/"}
          variant="text"
          color="inherit"
          sx={{
            px: 1.5,
            fontWeight: 500,
            "&[aria-current='page']": { bgcolor: "action.selected" },
          }}
        >
          {label(link)}
        </Button>
      )) }
    </Box>
  );
}

export default AppBarNav;
