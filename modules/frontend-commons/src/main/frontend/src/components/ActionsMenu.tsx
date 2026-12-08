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

import { createContext, use, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";

import MenuIcon from "@mui/icons-material/Menu";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Box, IconButton, Menu } from "@mui/material";

import { TOUCH_TARGET } from "../touchTarget";
import { usePhone } from "../usePhone";

export interface InMenu {
  close: () => void;
  // Stands for the button of an action chosen in the menu, since the menu closes with the choice
  trigger: HTMLElement;
}

// Set while actions are the lines of a menu; null while they are buttons
export const ActionsMenuContext = createContext<InMenu | null>(null);

interface ActionsMenuProps {
  // Names the button that opens it, such as "Actions for “Consent”"
  label: string;
  // Leaves the actions as buttons, even on a phone
  inline?: boolean;
  // Makes the actions the lines of a menu, or buttons, whatever the screen's width
  collapsed?: boolean;
  // The size of the button's icon, small by default
  iconSize?: "small" | "medium";
  // Draws the button as three horizontal lines, in place of three dots
  hamburger?: boolean;
  children: ReactNode;
}

// The menu's lines, in document order. A page may portal some into the menu, inside a list of their own.
const LINE_SELECTOR = '[role^="menuitem"]:not([aria-disabled="true"])';

// Moves the focus among all the menu's lines. MUI's own keys move it only among the lines of one list.
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const lines = [ ...event.currentTarget.querySelectorAll<HTMLElement>(LINE_SELECTOR) ];
  const at = lines.indexOf(document.activeElement as HTMLElement);
  const next = {
    ArrowDown: lines[(at + 1) % lines.length],
    ArrowUp: lines.at(at < 0 ? -1 : at - 1),
    Home: lines[0],
    End: lines.at(-1),
  }[event.key];
  if (next) {
    event.preventDefault();
    event.stopPropagation();
    next.focus();
  }
}

// Holds the actions on one thing. On a phone, they are the named lines of one menu, whose button is hidden when there
// is nothing to offer. Elsewhere, and inside another menu, they are shown as they are. The menu stays mounted, so that
// a dialog an action opens outlives the menu closing.
export function ActionsMenu({
  label,
  inline,
  collapsed,
  iconSize = "small",
  hamburger,
  children,
}: ActionsMenuProps) {
  const phone = usePhone();
  const [ holder, setHolder ] = useState<HTMLSpanElement | null>(null);
  const [ anchor, setAnchor ] = useState<HTMLElement | null>(null);
  const [ list, setList ] = useState<HTMLUListElement | null>(null);
  const [ empty, setEmpty ] = useState(false);
  const inMenu = useInActionsMenu();
  const menu = useMemo(() => holder && { close: () => setAnchor(null), trigger: holder }, [ holder ]);

  // Actions may come and go, or load, after the menu is drawn
  useEffect(() => {
    if (!list) {
      return;
    }
    const update = () => setEmpty(list.querySelector('[role^="menuitem"]') === null);
    update();
    const observer = new MutationObserver(update);
    observer.observe(list, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ list ]);

  if (inMenu || !(collapsed ?? phone)) {
    return children;
  }
  return (
    <Box component="span" ref={setHolder} tabIndex={-1} sx={{ display: "inline-flex", outline: "none" }}>
      { inline ? children : (
        <>
          <IconButton size="small" aria-label={label} aria-haspopup="menu" aria-expanded={anchor !== null}
            onClick={event => setAnchor(event.currentTarget)}
            sx={{ ...TOUCH_TARGET, display: empty ? "none" : undefined }}>
            { hamburger ? <MenuIcon fontSize={iconSize} /> : <MoreVertIcon fontSize={iconSize} /> }
          </IconButton>
          { menu && (
            <Menu anchorEl={anchor} open={anchor !== null} onClose={menu.close} keepMounted disableAutoFocusItem
              slotProps={{ list: { ref: setList, onKeyDownCapture: moveFocus } }}>
              <ActionsMenuContext value={menu}>
                {children}
              </ActionsMenuContext>
            </Menu>
          ) }
        </>
      ) }
    </Box>
  );
}

// Whether the caller is rendered as part of an ActionsMenu's menu.
export function useInActionsMenu() {
  return use(ActionsMenuContext) !== null;
}
