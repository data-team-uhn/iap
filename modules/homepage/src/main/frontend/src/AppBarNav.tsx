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

import { Box } from "@mui/material";

import { useInActionsMenu } from "@iap/frontend-commons/components/ActionsMenu";
import { PageAction } from "@iap/frontend-commons/components/PageActions";
import { useIsWorkspacePage } from "@iap/frontend-commons/workspacePage";
import { type Extension } from "@iap/ui-extension/ExtensionList";
import { loadExtensions, visibleInPersona } from "@iap/ui-extension/extensionManager";
import { usePersona } from "@iap/ui-extension/personas";

// The current page's link is tinted, with a line along one edge, since the tint alone is faint
const CURRENT_LINK = "& [aria-current='page']";
const CURRENT_LINE = {
  content: '""',
  position: "absolute",
  borderStyle: "solid",
  borderWidth: 0,
  borderColor: "primary.main",
};

// The app bar's navigation: a link for each extension on the `iap/appBar/nav` point, with its label in `ext:name` and
// its path in `ext:targetURL`. Only the links for the active persona are shown. In the compact bar's menu, they are
// lines. A workspace page needs the room, and has none.
function AppBarNav() {
  const inMenu = useInActionsMenu();
  const workspace = useIsWorkspacePage();
  const persona = usePersona();
  const [ extensions, setExtensions ] = useState<Extension[]>([]);

  useEffect(() => {
    loadExtensions("AppBarNav")
      .then(loaded => setExtensions(loaded))
      .catch((err: unknown) => console.error("Something went wrong loading the app bar navigation", err));
  }, []);

  const shown = extensions.filter(extension => visibleInPersona(extension, persona));
  if (workspace || shown.length === 0) {
    return null;
  }
  const links = shown.map(extension => {
    const target = (extension["ext:targetURL"] as string | undefined) ?? "/";
    const label = (extension["ext:name"] as string | undefined) ?? target;
    return <PageAction key={target} label={label} to={target} variant="text" />;
  });

  if (inMenu) {
    return (
      <Box
        role="group"
        aria-label="Navigation"
        sx={{
          "& [role='menuitem']": { whiteSpace: "normal" },
          [CURRENT_LINK]: { bgcolor: "action.selected" },
          [`${CURRENT_LINK}::before`]: {
            ...CURRENT_LINE, insetBlock: 0, insetInlineStart: 0, borderInlineStartWidth: 3,
          },
        }}
      >
        {links}
      </Box>
    );
  }
  return (
    <Box
      component="nav"
      aria-label="Main"
      sx={{
        display: "flex",
        gap: 0.5,
        flex: "none",
        ml: 2,
        "& a": { px: 1.5 },
        [CURRENT_LINK]: { bgcolor: "action.selected" },
        [`${CURRENT_LINK}::after`]: { ...CURRENT_LINE, insetInline: 0, insetBlockEnd: 0, borderBlockEndWidth: 2 },
      }}
    >
      {links}
    </Box>
  );
}

export default AppBarNav;
