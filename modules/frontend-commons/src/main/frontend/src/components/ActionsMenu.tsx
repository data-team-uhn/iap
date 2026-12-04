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

import { createContext, use, useEffect, useState, type ReactNode } from "react";

import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Box, IconButton, Menu } from "@mui/material";

import { TOUCH_TARGET } from "../touchTarget";
import { usePhone } from "../usePhone";

interface InMenu {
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
  children: ReactNode;
}

// Holds the actions on one thing. On a phone, they are the named lines of one menu, whose button is hidden when there
// is nothing to offer. Elsewhere, they are shown as they are. The menu stays mounted, so that a dialog an action opens
// outlives the menu closing.
export function ActionsMenu({ label, inline, collapsed, children }: ActionsMenuProps) {
  const phone = usePhone();
  const [ holder, setHolder ] = useState<HTMLSpanElement | null>(null);
  const [ anchor, setAnchor ] = useState<HTMLElement | null>(null);
  const [ list, setList ] = useState<HTMLUListElement | null>(null);
  const [ empty, setEmpty ] = useState(false);

  // Actions may come and go, or load, after the menu is drawn
  useEffect(() => {
    if (!list) {
      return;
    }
    const update = () => setEmpty(list.childElementCount === 0);
    update();
    const observer = new MutationObserver(update);
    observer.observe(list, { childList: true });
    return () => observer.disconnect();
  }, [ list ]);

  if (!(collapsed ?? phone)) {
    return children;
  }
  const close = () => setAnchor(null);
  return (
    <Box component="span" ref={setHolder} tabIndex={-1} sx={{ display: "inline-flex", outline: "none" }}>
      { inline ? children : (
        <>
          <IconButton size="small" aria-label={label} aria-haspopup="menu" aria-expanded={anchor !== null}
            onClick={event => setAnchor(event.currentTarget)}
            sx={{ ...TOUCH_TARGET, display: empty ? "none" : undefined }}>
            <MoreVertIcon fontSize="small" />
          </IconButton>
          { holder && (
            <Menu anchorEl={anchor} open={anchor !== null} onClose={close} keepMounted disableAutoFocusItem
              slotProps={{ list: { ref: setList } }}>
              <ActionsMenuContext value={{ close, trigger: holder }}>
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
