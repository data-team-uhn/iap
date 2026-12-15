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
import { getAppBarColor } from "@iap/frontend-commons/surfaceColors";
import { ExtensionList, type Extension } from "@iap/ui-extension/ExtensionList";
import { loadExtensions } from "@iap/ui-extension/extensionManager";

// The application bar: a row of the extensions on the `iap/appBar/entry` point.
//
// An entry's `ext:appBarSection` puts it in the `start`, `middle` or `end` section of the row. An
// entry without one is at the start, and an entry naming any other section is not shown. Within a
// section, entries follow their `defaultOrder`. An entry that needs more room can grow itself.
//
// While the bar is compact, the end section keeps only the entries whose `ext:appBarPriority` is `high`, and the start
// section only those that do not say `normal`. The others are the lines of one hamburger menu, after the page's own
// actions. An entry reads `ActionsMenuContext` to render as a line there.
function AppBar() {
  const [ entries, setEntries ] = useState<Extension[]>([]);
  const compact = useIsAppBarCompact();

  useEffect(() => {
    loadExtensions("AppBarEntry")
      .then(extensions => setEntries(extensions))
      .catch((err: unknown) => console.error("Something went wrong loading the app bar entries", err));
  }, []);

  const section = (name: string) =>
    entries.filter(entry => (entry["ext:appBarSection"] ?? "start") === name);
  const high = (entry: Extension) => entry["ext:appBarPriority"] === "high";
  const normal = (entry: Extension) => entry["ext:appBarPriority"] === "normal";
  const start = section("start");
  const color = getAppBarColor();

  return (
    <Toolbar
      // The page's banner, which More details opens below
      component="header"
      variant="dense"
      // On a colour of its own, which is dark, everything in the bar takes the dark scheme's colours
      className={color && "dark"}
      sx={{
        // 4px, so that the logo and four buttons fit a 360px phone
        gap: 0.5,
        bgcolor: color ?? "background.tinted",
        color: "text.primary",
        // 48px high below `sm`, as a dense toolbar is, and 64px from `sm` up, or 56px on a colour of its own
        minHeight: { sm: color ? 56 : 64 },
      }}
    >
      <ExtensionList extensions={compact ? start.filter(entry => !normal(entry)) : start} />
      { /* The spacers share the free space, so that the middle section is centered between the
           other two, and the end section is at the far edge */ }
      <Box sx={{ flexGrow: 1 }} />
      <ExtensionList extensions={section("middle")} />
      <Box sx={{ flexGrow: 1 }} />
      { compact ? (
        <>
          <ExtensionList extensions={section("end").filter(high)} />
          <ActionsMenu label="More" collapsed hamburger iconSize="medium">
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
            <ExtensionList extensions={[ ...start.filter(normal), ...section("end").filter(entry => !high(entry)) ]} />
          </ActionsMenu>
        </>
      ) : <ExtensionList extensions={section("end")} /> }
    </Toolbar>
  );
}

export default AppBar;
