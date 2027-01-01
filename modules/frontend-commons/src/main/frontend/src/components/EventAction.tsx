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

import { createContext, use, useState, type ReactNode, type Ref } from "react";

import { Box, Button, DialogContentText, IconButton, ListItemIcon, ListItemText, MenuItem, Tooltip } from "@mui/material";
import { Link as RouterLink, NavLink } from "react-router";

import { useAuthenticatedFetch } from "../reLogin";
import { isRefusal } from "../requestFailure";
import { TOUCH_TARGET } from "../touchTarget";
import { sendEvent } from "../workflowEvents";
import { ActionsMenuContext } from "./ActionsMenu";
import ConfirmActionDialog from "./ConfirmActionDialog";
import { useNotice } from "./NoticeSnackbar";

// Disables every ActionIcon inside it, such as the actions of a page holding unsaved changes
export const ActionsDisabledContext = createContext(false);

interface EventProps {
  // The path of the node the event is sent to
  path: string;
  // Called once the event is done, to read the node again
  reload: () => void | Promise<void>;
  // Names the button, in its tooltip, and the confirm button
  label: string;
  // What the confirm button says while the event is sent, such as "Removing…"
  workingLabel?: string;
  // The name of the workflow event, such as "retire"
  event: string;
  // What the event says besides its name, such as which link to remove
  params?: Record<string, string>;
  // The confirmation dialog's title
  title: string;
  // What the event does, shown in the confirmation dialog
  explanation: ReactNode;
  // The notice raised once the event is done; none if undefined
  done?: string;
  // The confirm button's color
  color?: "primary" | "warning" | "error";
}

// A workflow event sent to a node from an icon button, after a confirmation.
export function EventAction({ icon, ...event }: EventProps & { icon: ReactNode }) {
  return <ConfirmedEvent {...event} trigger={open => <ActionIcon label={event.label} icon={icon} onClick={open} />} />;
}

// The same from a text button, for the action of an `Alert`, which takes the alert's color.
export function EventButton(event: EventProps) {
  return (
    <ConfirmedEvent
      {...event}
      trigger={open => <Button color="inherit" size="small" onClick={open}>{event.label}</Button>}
    />
  );
}

// `trigger` renders what opens the confirmation. A refusal leaves the confirm button disabled.
function ConfirmedEvent({
  path, reload, label, workingLabel, event, params, title, explanation, done, color, trigger,
}: EventProps & { trigger: (open: () => void) => ReactNode }) {
  const [ confirming, setConfirming ] = useState(false);
  const doFetch = useAuthenticatedFetch();
  const notify = useNotice();
  return (
    <>
      { trigger(() => setConfirming(true)) }
      { confirming && (
        <ConfirmActionDialog
          title={title}
          confirmLabel={label}
          workingLabel={workingLabel}
          confirmColor={color}
          onConfirm={async () => {
            await sendEvent(doFetch, path, event, params);
            if (done) {
              notify({ title: done, severity: "success" });
            }
            await reload();
          }}
          isFinal={isRefusal}
          onClose={() => setConfirming(false)}
        >
          <DialogContentText>{explanation}</DialogContentText>
        </ConfirmActionDialog>
      ) }
    </>
  );
}

// One action, as an icon button named by its tooltip, or as a named line in an ActionsMenu. `pressed` shows whether
// an action that toggles is on. `onClick` is given the element that stands for the action: the button, or the element
// that held the menu. `to` is the in-app path of an action that only goes somewhere, which is then a link there.
// `size` and `edge` pass on to the button.
export function ActionIcon({
  label, icon, onClick, pressed, color = "default", disabled, loading, ref, to, size = "small", edge = false,
}: {
  label: string;
  icon: ReactNode;
  onClick?: (trigger: HTMLElement) => void;
  pressed?: boolean;
  color?: "default" | "primary" | "error";
  disabled?: boolean;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
  to?: string;
  size?: "small" | "medium";
  edge?: "start" | "end" | false;
}) {
  const menu = use(ActionsMenuContext);
  const off = use(ActionsDisabledContext) || disabled === true;
  const named = (
    <>
      <ListItemIcon>{icon}</ListItemIcon>
      <ListItemText>{label}</ListItemText>
    </>
  );
  if (menu && to !== undefined) {
    return <MenuItem component={NavLink} to={to} onClick={menu.close}>{named}</MenuItem>;
  }
  if (menu) {
    return (
      <MenuItem disabled={off} onClick={() => {
        menu.close();
        onClick?.(menu.trigger);
      }}>
        {named}
      </MenuItem>
    );
  }
  if (to !== undefined) {
    // Not a NavLink, which would announce a back arrow as the current page, since it leads to a page above that one
    return (
      <Tooltip title={label}>
        <IconButton size={size} edge={edge} aria-label={label} component={RouterLink} to={to} sx={TOUCH_TARGET}>
          {icon}
        </IconButton>
      </Tooltip>
    );
  }
  return (
    <Tooltip title={label}>
      {/* A disabled button fires no events, so the tooltip listens on what holds it */}
      <Box component="span" sx={{ display: "inline-flex" }}>
        <IconButton ref={ref} size={size} edge={edge} aria-label={label} aria-pressed={pressed}
          color={pressed ? "primary" : color} disabled={off} loading={loading}
          onClick={event => onClick?.(event.currentTarget)} sx={TOUCH_TARGET}>
          {icon}
        </IconButton>
      </Box>
    </Tooltip>
  );
}
