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

import { useRef, useState } from "react";

import CloseOutlined from "@mui/icons-material/CloseOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import { Badge, Box, IconButton, Tooltip, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";

import { AppBarSearchPortal, useAppBarSlot } from "../appBarSlot";
import { TOUCH_TARGET } from "../touchTarget";
import { ActionIcon } from "./EventAction";
import FindField, { type FindFieldProps } from "./FindField";

// For a page: a search field in the app bar, at the start of its end section. From `md` up it is the field, 300px
// wide and widening while it has the focus. Below `md` it is a search button, with a dot while a query is active, that
// opens the field across the whole bar. Where the bar has no search slot, it is the field in its place on the page. The
// page keeps the query, and the field's props are those of FindField.
function AppBarSearch(props: Omit<FindFieldProps, "focusOnMount" | "sx">) {
  const wide = useMediaQuery(useTheme().breakpoints.up("md"), { noSsr: true });
  const inBar = useAppBarSlot("search") !== null;
  const [ open, setOpen ] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // The overlay closes once the screen has room for the field, and stays closed when it narrows again
  if (wide && open) {
    setOpen(false);
  }
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <AppBarSearchPortal>
      { wide || !inBar ? (
        <FindField
          {...props}
          sx={{
            width: 300, maxWidth: "100%", transition: theme => theme.transitions.create("width"),
            "&:focus-within": { width: 440 },
          }}
        />
      ) : (
        <>
          <Tooltip title={props.label}>
            <IconButton
              ref={button}
              size="small"
              aria-label={props.query === "" ? props.label : `${props.label}, search active`}
              aria-expanded={open}
              onClick={() => setOpen(true)}
              sx={TOUCH_TARGET}
            >
              <Badge color="primary" variant="dot" invisible={props.query === ""}>
                <SearchOutlined />
              </Badge>
            </IconButton>
          </Tooltip>
          { open && (
            // Covers the whole bar, which positions its own children
            <Box
              sx={{
                position: "absolute", inset: 0, zIndex: 1, display: "flex", alignItems: "center", gap: 0.5, px: 2,
                bgcolor: "background.tinted",
              }}
              // Escape clears a query first, and closes the search once there is none
              onKeyDown={event => {
                if (event.key === "Escape" && props.query === "") {
                  close();
                }
              }}
              // The bar's other controls are under the overlay, so it closes when the focus moves to one of them. A
              // focus that goes nowhere, as when the window loses it, leaves the search open.
              onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                  setOpen(false);
                }
              }}
            >
              <FindField {...props} focusOnMount sx={{ flex: 1 }} />
              <ActionIcon label="Close the search" icon={<CloseOutlined />} onClick={close} />
            </Box>
          )}
        </>
      )}
    </AppBarSearchPortal>
  );
}

export default AppBarSearch;
