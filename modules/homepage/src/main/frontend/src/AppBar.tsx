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

import { Box, Toolbar } from "@mui/material";

import { AppBarSlot, useIsAppBarCompact } from "@iap/frontend-commons/appBarSlot";
import { ActionsMenu } from "@iap/frontend-commons/components/ActionsMenu";
import { ExtensionList, type Extension } from "@iap/ui-extension/ExtensionList";
import { loadExtensions } from "@iap/ui-extension/extensionManager";

// The application bar: a row of the extensions on the `iap/appBar/entry` point.
//
// An entry's `ext:appBarSection` puts it in the `start`, `middle` or `end` section of the row. An
// entry without one is at the start, and an entry naming any other section is not shown. Within a
// section, entries follow their `defaultOrder`. An entry that needs more room can grow itself.
//
// An entry's `ext:appBarPriority` is `high` or `normal`, `high` by default in the start and middle sections and `normal`
// in the end section. While the bar is compact, only the `high` entries stay in the row. The `normal` ones are the lines
// of one hamburger menu: the start and middle sections' first, then the page's own actions, then the end section's. An
// entry reads `ActionsMenuContext` to render as a line there. An entry with `ext:appBarCompactBelow` set to `sm` follows
// the compact bar only below `sm`, so that it stays in the row on a width in between.
function AppBar() {
  const [ entries, setEntries ] = useState<Extension[]>([]);
  const compact = useIsAppBarCompact();
  const compactSm = useIsAppBarCompact("sm");

  useEffect(() => {
    loadExtensions("AppBarEntry")
      .then(extensions => setEntries(extensions))
      .catch((err: unknown) => console.error("Something went wrong loading the app bar entries", err));
  }, []);

  const section = (name: string) =>
    entries.filter(entry => (entry["ext:appBarSection"] ?? "start") === name);
  const high = (entry: Extension) =>
    (entry["ext:appBarPriority"] ?? (entry["ext:appBarSection"] === "end" ? "normal" : "high")) === "high";
  const collapsed = (entry: Extension) => (entry["ext:appBarCompactBelow"] === "sm" ? compactSm : compact);
  const inRow = (name: string) => section(name).filter(entry => !collapsed(entry) || high(entry));
  const inMenu = (name: string) => section(name).filter(entry => collapsed(entry) && !high(entry));

  return (
    <Toolbar
      // The page's banner, which More details opens below
      component="header"
      variant="dense"
      sx={{
        // 4px, so that the logo and four buttons fit a 360px phone
        gap: 0.5,
        bgcolor: "background.tinted",
        // 48px high below `sm`, as a dense toolbar is, and 64px from `sm` up
        minHeight: { sm: 64 },
      }}
    >
      <ExtensionList extensions={inRow("start")} />
      { /* The spacers share the free space, so that the middle section is centered between the
           other two, and the end section is at the far edge */ }
      <Box sx={{ flexGrow: 1 }} />
      <ExtensionList extensions={inRow("middle")} />
      <Box sx={{ flexGrow: 1 }} />
      { compact ? (
        <>
          <ExtensionList extensions={inRow("end")} />
          <ActionsMenu label="More" collapsed hamburger iconSize="medium">
            <ExtensionList extensions={[ ...inMenu("start"), ...inMenu("middle") ]} />
            <AppBarSlot
              name="menu"
              sx={{
                display: "none",
                // The page's lines, then a rule spaced as a Divider in a menu is
                "&:has([role^='menuitem'])": {
                  display: "block",
                  borderBlockEnd: "1px solid",
                  borderColor: "divider",
                  pb: 1,
                  mb: 1,
                },
              }}
            />
            <ExtensionList extensions={inMenu("end")} />
          </ActionsMenu>
        </>
      ) : <ExtensionList extensions={inRow("end")} /> }
    </Toolbar>
  );
}

export default AppBar;
