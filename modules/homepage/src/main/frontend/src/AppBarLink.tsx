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

import { use } from "react";

import { Button } from "@mui/material";
import { Link as RouterLink, useLocation } from "react-router";

import { ActionsMenuContext } from "@iap/frontend-commons/components/ActionsMenu";
import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import { TOUCH_TARGET } from "@iap/frontend-commons/touchTarget";

// An app bar entry leading to one of the application's pages. The extension names it, with `ext:name`, and says where
// it leads, with `ext:targetURL`. It is marked while the page it leads to is shown, or any page under that one. In the
// compact app bar's menu, it is a line.
function AppBarLink({ extension }: { extension: Record<string, unknown> }) {
  const label = String(extension["ext:name"]);
  const to = String(extension["ext:targetURL"]);
  const { pathname } = useLocation();
  const inMenu = use(ActionsMenuContext) !== null;

  if (inMenu) {
    return <ActionIcon label={label} icon={null} to={to} />;
  }
  const here = pathname === to;
  const current = here || (to !== "/" && pathname.startsWith(`${to}/`));
  return (
    <Button
      component={RouterLink}
      to={to}
      color="inherit"
      variant="text"
      aria-current={here ? "page" : current ? "true" : undefined}
      sx={{
        ...TOUCH_TARGET,
        flexShrink: 0,
        px: 1.5,
        fontSize: "0.875rem",
        fontWeight: "fontWeightRegular",
        ...current ? { bgcolor: "action.selected" } : { color: "text.secondary" },
      }}
    >
      {label}
    </Button>
  );
}

export default AppBarLink;
