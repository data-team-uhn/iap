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

import { ButtonBase, Typography } from "@mui/material";

// A button showing how many entities are in one state, such as "3 In review", and whether that state is chosen. A
// dash holds the place of a count not known yet. A count the server stopped short of ends with "+". A `warning`
// tile is tinted while its count is above zero.
export default function CountTile({ label, count, approximate = false, chosen, onChoose, warning = false }: {
  label: string;
  count?: number;
  approximate?: boolean;
  chosen: boolean;
  onChoose: () => void;
  warning?: boolean;
}) {
  const tinted = warning && count !== undefined && count > 0;
  return (
    <ButtonBase aria-pressed={chosen} aria-busy={count === undefined} onClick={onChoose}
      sx={theme => ({ display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "flex-start",
        p: 1.5, borderRadius: 1.5,
        border: 1, textAlign: "start",
        borderColor: chosen ? "primary.main" : tinted ? theme.alpha(theme.palette.warning.main, 0.4) : "divider",
        bgcolor: chosen ? theme.alpha(theme.palette.primary.main, 0.08)
          : tinted ? theme.alpha(theme.palette.warning.main, 0.07) : "background.paper",
        "&:hover": { bgcolor: theme.alpha(theme.palette.primary.main, chosen ? 0.12 : 0.04) },
        "&.Mui-focusVisible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } })}>
      <Typography variant="h5" component="span" aria-hidden={count === undefined ? true : undefined}
        sx={{ color: "text.primary", fontWeight: "fontWeightBold", lineHeight: 1.2 }}>
        {count === undefined ? "–" : `${count}${approximate ? "+" : ""}`}
      </Typography>
      <Typography variant="body2" component="span"
        sx={{ color: chosen ? "primary.main" : tinted ? "warning.dark" : "text.secondary", lineHeight: 1.3 }}>
        {label}
      </Typography>
    </ButtonBase>
  );
}
