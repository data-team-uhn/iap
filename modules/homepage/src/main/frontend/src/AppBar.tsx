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

import MenuIcon from "@mui/icons-material/Menu";
import { Badge, Box, Toolbar } from "@mui/material";

import { AppBarSlot, useAppBarMenuNoticeText, useIsAppBarCompact } from "@iap/frontend-commons/appBarSlot";
import { CollapsedActions } from "@iap/frontend-commons/components/ActionsMenu";
import { ExtensionList, type Extension } from "@iap/ui-extension/ExtensionList";
import { loadExtensions } from "@iap/ui-extension/extensionManager";

// The section an entry is in, and whether it stays in the row of a compact bar, as `high`, or joins the menu
const sectionOf = (entry: Extension) => entry["ext:appBarSection"] ?? "start";
const priorityOf = (entry: Extension) =>
  entry["ext:appBarPriority"] ?? (sectionOf(entry) === "end" ? "normal" : "high");

// A group of the hamburger menu's lines, and after them a rule spaced as a Divider in a menu is. Hidden without lines.
const MENU_GROUP = {
  display: "none",
  "&:has([role^='menuitem'])": {
    display: "block",
    borderBlockEnd: "1px solid",
    borderColor: "divider",
    pb: 1,
    mb: 1,
  },
};

// The application bar: a row of the extensions on the `iap/appBar/entry` point.
//
// An entry's `ext:appBarSection` puts it in the `start`, `middle` or `end` section of the row. An
// entry without one is at the start, and an entry naming any other section is not shown. Within a
// section, entries follow their `defaultOrder`. An entry that needs more room can grow itself.
//
// While the bar is compact, only the entries whose `ext:appBarPriority` is `high` stay in the row, which is the default
// in the start and middle sections. The others are the lines of one hamburger menu: the start and middle sections'
// first, then the page's own actions, then the end section's. An entry reads `ActionsMenuContext` to render as a line
// there. An entry with `ext:appBarCompactBelow` set to `sm` stays in the row down to that width, unless a page asks for
// a compact bar. The menu's button has a dot while the page has a notice about its own actions.
function AppBar() {
  const [ entries, setEntries ] = useState<Extension[]>([]);
  const compact = useIsAppBarCompact();
  const compactBelowSm = useIsAppBarCompact("sm");
  const notice = useAppBarMenuNoticeText();

  useEffect(() => {
    loadExtensions("AppBarEntry")
      .then(extensions => setEntries(extensions))
      .catch((err: unknown) => console.error("Something went wrong loading the app bar entries", err));
  }, []);

  const section = (name: string) => entries.filter(entry => sectionOf(entry) === name);
  const isCompact = (entry: Extension) => (entry["ext:appBarCompactBelow"] === "sm" ? compactBelowSm : compact);
  const staysInRow = (entry: Extension) => priorityOf(entry) === "high" || !isCompact(entry);
  const inRow = (name: string) => section(name).filter(staysInRow);
  const inMenu = (name: string) => section(name).filter(entry => !staysInRow(entry));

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
        // MUI lets a button shrink until its name runs over the next control. The page's heading gives up its room
        // instead.
        "& > .MuiButton-root": { flexShrink: 0 },
      }}
    >
      <ExtensionList extensions={inRow("start")} />
      { /* The spacers share the free space, so that the middle section is centered between the
           other two, and the end section is at the far edge */ }
      <Box sx={{ flexGrow: 1 }} />
      <ExtensionList extensions={inRow("middle")} />
      <Box sx={{ flexGrow: 1 }} />
      <ExtensionList extensions={inRow("end")} />
      { compact && (
        <CollapsedActions
          label={notice ? `More, ${notice}` : "More"}
          icon={<Badge color="primary" variant="dot" invisible={!notice}><MenuIcon /></Badge>}
        >
          <Box sx={MENU_GROUP}>
            <ExtensionList extensions={[ ...inMenu("start"), ...inMenu("middle") ]} />
          </Box>
          <AppBarSlot name="menu" sx={MENU_GROUP} />
          <ExtensionList extensions={inMenu("end")} />
        </CollapsedActions>
      ) }
    </Toolbar>
  );
}

export default AppBar;
