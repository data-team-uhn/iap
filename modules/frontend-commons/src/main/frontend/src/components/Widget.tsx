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

import { createContext, useContext, useEffect, type ReactNode } from "react";

import {
  Box,
  Link as MuiLink,
  Paper,
  Stack,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { styled, useTheme } from "@mui/material/styles";
import { Link as RouterLink } from "react-router";

import { getPageColor } from "../surfaceColors";

// The surface a dashboard widget sits on. An emphasised widget sits on the theme's tinted surface,
// and a borderless one has no fill.
const WidgetSurface = styled(Paper, {
  shouldForwardProp: prop => prop !== "emphasis" && prop !== "borderless",
})<{ emphasis?: boolean; borderless?: boolean }>(({ theme, emphasis, borderless }) => ({
  padding: theme.spacing(2.5),
  // Rounder than what is inside it
  borderRadius: 8,
  // Fills its grid cell, so widgets sharing a row are the same height
  height: "100%",
  // The fill sets a widget apart from the page, so it needs no border, unless the deployment has its own page colour,
  // which may be too light for that
  ...(getPageColor() === undefined || borderless) && { border: "none" },
  // Content wider than the widget, such as a table on a phone, scrolls sideways inside it rather than
  // widening the dashboard
  overflowX: "auto",
  ...(emphasis && { backgroundColor: (theme.vars ?? theme).palette.background.tinted }),
  ...(borderless && { backgroundColor: "transparent" }),
}));

// Whether the widget is filling the height it is given, which its content then shares out, scrolling what it lists,
// rather than growing to it
const WidgetFillContext = createContext(false);
export const useWidgetFill = () => useContext(WidgetFillContext);

// Hides the widget's place on the dashboard, frame included, while `hidden` is true, so that a widget with nothing to
// show takes no room. Outside a dashboard, such as in a test, it does nothing.
export const WidgetHiddenContext = createContext<(hidden: boolean) => void>(() => undefined);
export function useWidgetHidden(hidden: boolean): void {
  const setHidden = useContext(WidgetHiddenContext);
  useEffect(() => {
    setHidden(hidden);
    return () => setHidden(false);
  }, [ hidden, setHidden ]);
}

interface WidgetProps {
  // The heading at the top of the widget, which also names the widget's region. Without it, the
  // content draws any heading.
  title?: string;
  // The in-app path the title links to; the title is plain text without it.
  titleHref?: string;
  // A line under the title, such as a short description of the content.
  subtitle?: string;
  // Shown at the end of the header row, such as a button.
  action?: ReactNode;
  // Puts the widget on a tinted surface.
  emphasis?: boolean;
  // Drops the surface's fill, so the widget sits on the page.
  borderless?: boolean;
  // Leaves out the title, subtitle and action, for content that draws its own header.
  hideHeader?: boolean;
  // On a wide screen, fills the height it is given, its content sharing it out (see useWidgetFill); elsewhere, as
  // tall as its content.
  fill?: boolean;
  children: ReactNode;
}

// The frame around one dashboard widget's content: a surface, with a header of a title, a subtitle
// and an action, each optional.
function Widget({ title, titleHref, subtitle, action, emphasis, borderless, hideHeader, fill = false,
  children }: WidgetProps) {
  const filling = useMediaQuery(useTheme().breakpoints.up("lg")) && fill;
  // A titled widget is a region named by its title, even when its header is hidden
  const named = Boolean(title);
  return (
    <WidgetSurface
      emphasis={emphasis}
      borderless={borderless}
      role={named ? "region" : undefined}
      aria-label={named ? title : undefined}
      sx={filling ? { display: "flex", flexDirection: "column" } : undefined}
    >
      {/* An empty title or subtitle counts as absent, hence `||` rather than `??` */}
      {/* eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing */}
      { !hideHeader && (title || subtitle || action) && (
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", gap: 1, mb: 2 }}>
          <Box>
            { title && (
              <Typography variant="h6">
                { titleHref
                  ? <MuiLink component={RouterLink} to={titleHref} color="inherit" underline="hover">{title}</MuiLink>
                  : title }
              </Typography>
            ) }
            { subtitle && <Typography variant="caption">{subtitle}</Typography> }
          </Box>
          {action}
        </Stack>
      ) }
      {/* The content's own box, the same filling or not, for the content not to be made anew as the screen widens */}
      <Box sx={filling ? { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } : undefined}>
        <WidgetFillContext value={filling}>{children}</WidgetFillContext>
      </Box>
    </WidgetSurface>
  );
}

export default Widget;
