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

import { Box, Stack, Tooltip, Typography } from "@mui/material";

const ELLIPSIS = { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

interface AppBarTitleProps {
  // The page's title, such as "Version 1.0"
  title: string;
  // Small print above the title, such as the workflow a version is of
  overline?: ReactNode;
  // Chips after the overline, such as a version's lifecycle
  status?: ReactNode;
  // A short description of the page's subject, last on the overline's line, cut short first when room runs out
  details?: ReactNode;
}

// A page's heading laid out for the app bar, through AppBarHeading: a line of small print over the title.
// A long title is cut short, and shown whole on hover. A phone shows the title alone.
function AppBarTitle({ title, overline, status, details }: AppBarTitleProps) {
  const smallPrint = [ overline, status, details ].some(Boolean);
  return (
    <Box sx={{ minInlineSize: 0 }}>
      { smallPrint && (
        <Stack
          direction="row"
          sx={{ display: { xs: "none", sm: "flex" }, alignItems: "center", gap: 1, minInlineSize: 0 }}
        >
          { overline && (
            <Typography
              variant="caption"
              sx={{
                ...ELLIPSIS,
                color: "primary.main",
                fontWeight: "fontWeightBold",
                flexShrink: 0,
                maxInlineSize: "50%",
              }}
            >
              {overline}
            </Typography>
          )}
          { status && <Box sx={{ display: "flex", gap: 0.5, flexShrink: 0 }}>{status}</Box> }
          { details && (
            <Tooltip title={details}>
              <Typography variant="caption" sx={ELLIPSIS}>{details}</Typography>
            </Tooltip>
          )}
        </Stack>
      )}
      <Tooltip title={title}>
        <Typography
          variant="subtitle1"
          component="h1"
          sx={{ ...ELLIPSIS, fontWeight: "fontWeightBold", color: "primary.main", lineHeight: 1.3 }}
        >
          {title}
        </Typography>
      </Tooltip>
    </Box>
  );
}

export default AppBarTitle;
