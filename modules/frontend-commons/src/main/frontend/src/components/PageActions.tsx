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

import type { ReactNode } from "react";

import { Button, Stack } from "@mui/material";
import { NavLink } from "react-router";

import { TOUCH_TARGET } from "../touchTarget";
import { useInActionsMenu } from "./ActionsMenu";
import { ActionIcon } from "./EventAction";

// Holds a page's actions. They sit in a row, or are the lines of the menu they are in, so a page never lays them out.
export function PageActions({ children }: { children: ReactNode }) {
  if (useInActionsMenu()) {
    return children;
  }
  return <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>{children}</Stack>;
}

interface PageActionProps {
  label: string;
  // Shown before the label
  icon?: ReactNode;
  onClick?: () => void;
  // The in-app path of an action that only goes somewhere, which is then a link there. The link has `aria-current` on
  // that page and on the pages below it.
  to?: string;
  disabled?: boolean;
  // Shows that the action is under way, and refuses another click
  loading?: boolean;
  // How the button stands out. A menu line is the same for all.
  variant?: "contained" | "outlined" | "text";
}

// One named action of a page: a button in a row, a line in a menu
export function PageAction({
  label,
  icon,
  onClick,
  to,
  disabled,
  loading,
  variant = "outlined",
}: PageActionProps) {
  const inMenu = useInActionsMenu();
  if (inMenu) {
    return (
      <ActionIcon
        label={label}
        icon={icon}
        onClick={onClick}
        to={to}
        disabled={disabled === true || loading === true}
      />
    );
  }
  return (
    <Button
      variant={variant}
      // A word among the bar's own controls takes their color
      color={variant === "text" ? "inherit" : "primary"}
      startIcon={icon}
      onClick={onClick}
      disabled={disabled}
      loading={loading}
      sx={TOUCH_TARGET}
      {...(to !== undefined && { component: NavLink, to })}
    >
      {label}
    </Button>
  );
}
