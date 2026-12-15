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

// One standing's count, which, chosen, lists only what it counts, as a dashboard's submissions or a
// review's conversations; with what in it needs heeding, such as how many are overdue. Dense, it fits a side panel.
// Warning, it is tinted while it counts any, for a standing that waits on the person looking. Until the count is
// known, a dash holds its place.
export default function StandingTile({ label, count, chosen, onChoose, detail, dense = false, warning = false }: {
  label: string;
  count?: number;
  chosen: boolean;
  onChoose: () => void;
  detail?: string;
  dense?: boolean;
  warning?: boolean;
}) {
  const tinted = warning && count !== undefined && count > 0;
  return (
    <ButtonBase aria-pressed={chosen} onClick={onChoose}
      sx={theme => ({ display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "flex-start",
        p: dense ? 1 : 1.5, borderRadius: 1.5,
        border: 1, textAlign: "start",
        borderColor: chosen ? "primary.main" : tinted ? theme.alpha(theme.palette.warning.main, 0.4) : "divider",
        bgcolor: chosen ? theme.alpha(theme.palette.primary.main, 0.08)
          : tinted ? theme.alpha(theme.palette.warning.main, 0.07) : "background.paper",
        "&:hover": { bgcolor: theme.alpha(theme.palette.primary.main, chosen ? 0.12 : 0.04) } })}>
      <Typography variant={dense ? "h6" : "h5"} component="span"
        sx={{ color: "text.primary", fontWeight: "fontWeightBold", lineHeight: 1.2 }}>
        {count ?? "–"}
      </Typography>
      <Typography variant={dense ? "caption" : "body2"} component="span"
        sx={{ color: chosen ? "primary.main" : tinted ? "warning.dark" : "text.secondary", lineHeight: 1.3 }}>
        {label}
      </Typography>
      {detail && <Typography variant="caption" component="span" sx={{ color: "warning.main" }}>{detail}</Typography>}
    </ButtonBase>
  );
}
