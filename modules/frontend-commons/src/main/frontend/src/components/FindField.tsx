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

import { useEffect, useRef } from "react";

import CloseOutlined from "@mui/icons-material/CloseOutlined";
import KeyboardArrowDownOutlined from "@mui/icons-material/KeyboardArrowDownOutlined";
import KeyboardArrowUpOutlined from "@mui/icons-material/KeyboardArrowUpOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import {
  Box,
  IconButton,
  InputAdornment,
  TextField,
  Tooltip,
  Typography,
  type SxProps,
  type Theme,
} from "@mui/material";

import { TOUCH_REACH } from "../touchTarget";

export interface FindFieldProps {
  query: string;
  // The occurrence the search is on, counted through the whole page, and how many there are. There is no total
  // while the query is empty.
  position?: number;
  total?: number;
  // Whether the search is still reading, so that no match yet is not yet "Not found"
  busy?: boolean;
  // Names the field, such as "Search this submission"
  label: string;
  // Whether the field takes the focus when it appears
  focusOnMount?: boolean;
  // Styles the field's box, which is as wide as its parent unless this says otherwise
  sx?: SxProps<Theme>;
  onQuery: (query: string) => void;
  // Goes to the previous occurrence, or the next one
  onStep: (previous: boolean) => void;
}

function statusOf({ position, total, busy }: Pick<FindFieldProps, "position" | "total" | "busy">) {
  if (total === undefined) {
    return "";
  }
  if (total === 0) {
    return busy ? "Looking…" : "Not found";
  }
  return position === undefined ? `${total} found` : `${position} of ${total}`;
}

// A field for finding text in the page, as a browser does: the count, previous and next buttons, and a clear button
// appear once there is a query. Enter and the arrow keys step to the next occurrence, Shift+Enter and Up to the
// previous, and Escape clears.
function FindField({
  query,
  position,
  total,
  busy,
  label,
  focusOnMount,
  sx,
  onQuery,
  onStep,
}: FindFieldProps) {
  const status = statusOf({ position, total, busy });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnMount) {
      input.current?.focus();
    }
  }, [ focusOnMount ]);
  return (
    <Box sx={sx}>
      <TextField
        fullWidth
        size="small"
        value={query}
        placeholder={label}
        inputRef={input}
        onChange={event => onQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (!total) {
              return;
            }
            event.preventDefault();
            onStep(event.key === "ArrowUp" || (event.key === "Enter" && event.shiftKey));
          } else if (event.key === "Escape") {
            onQuery("");
          }
        }}
        sx={{ "& .MuiInputBase-root": { bgcolor: "background.paper" } }}
        slotProps={{
          input: {
            startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment>,
            endAdornment: query === "" ? undefined : (
              <InputAdornment position="end" sx={{ gap: 0.25 }}>
                { status && (
                  <Typography
                    variant="caption"
                    role="status"
                    sx={{ color: "text.secondary", whiteSpace: "nowrap", mr: 0.5 }}
                  >
                    {status}
                  </Typography>
                )}
                <Tooltip title="Previous (Shift+Enter)">
                  <span>
                    <IconButton size="small" aria-label="Previous" disabled={!total} onClick={() => onStep(true)}
                      sx={TOUCH_REACH}>
                      <KeyboardArrowUpOutlined fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Next (Enter)">
                  <span>
                    <IconButton size="small" aria-label="Next" disabled={!total} onClick={() => onStep(false)}
                      sx={TOUCH_REACH}>
                      <KeyboardArrowDownOutlined fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Clear (Esc)">
                  <IconButton size="small" aria-label="Clear the search" onClick={() => onQuery("")} sx={TOUCH_REACH}>
                    <CloseOutlined fontSize="small" />
                  </IconButton>
                </Tooltip>
              </InputAdornment>
            ),
          },
          htmlInput: { "aria-label": label },
        }}
      />
    </Box>
  );
}

export default FindField;
