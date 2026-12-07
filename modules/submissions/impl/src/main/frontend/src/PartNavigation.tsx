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

// PRETOTYPE. Under the part the study team is working on, the way through the submission, as a paged form has it:
// back to the part before, where this one stands among them, and on to the next, each named; on the last part, the
// request's next step instead, as its workflow names it. A part may offer a step of its own before going on, which can
// be skipped; while such a step runs, it holds the way on, showing how far it has got instead. A phone keeps it at the
// bottom of the screen.

import { type ReactNode } from "react";

import ArrowBackOutlined from "@mui/icons-material/ArrowBackOutlined";
import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import { Box, Button, Stack, Typography } from "@mui/material";

import type { Requirement } from "./submissionForm";

const ONE_LINE = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

// A step a part offers before going on: what it does, and the button doing it
export interface Offer {
  note: string;
  action: ReactNode;
}

export default function PartNavigation({ previous, next, at, count, step, offer, running, onGo, narrow = false }: {
  previous?: Requirement;
  next?: Requirement;
  // Where the part shown stands among them, from 0; none when the parts are not gone through one by one
  at?: number;
  count: number;
  // The request's next step, as buttons, shown where there is no part after this one
  step?: ReactNode;
  // A step of the part's own, offered in place of going on, which skipping goes on from
  offer?: Offer;
  // A step under way that holds the way on until it ends: how far it has got, and stopping it, in place of the rest
  running?: ReactNode;
  onGo: (part: Requirement) => void;
  // On a phone the buttons say only which way they go, the contents above naming the parts
  narrow?: boolean;
}) {
  const ahead = offer ? (
    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "flex-end", gap: 1 }}>
      {!narrow && <Typography variant="description" sx={{ textAlign: "end" }}>{offer.note}</Typography>}
      {next && <Button onClick={() => onGo(next)}>Skip</Button>}
      {offer.action}
    </Stack>
  ) : next ? (
    <Button variant="contained" endIcon={<ArrowForwardOutlined />} onClick={() => onGo(next)}
      aria-label={`Next, ${next.label}`} sx={{ minWidth: 0, maxWidth: "100%" }}>
      <Box component="span" sx={ONE_LINE}>{narrow ? "Next" : `Next: ${next.label}`}</Box>
    </Button>
  ) : step;
  return (
    <Box data-tour="steps" sx={{ px: { xs: 1.5, md: 2 }, py: 1, flexShrink: 0, borderTop: 1,
      borderColor: "divider", bgcolor: "background.paper", ...narrow ? { position: "sticky", bottom: 0, zIndex: 2 } : {} }}>
      {/* On a phone, what the offered step does says it over the buttons, having no room beside them */}
      {narrow && offer && !running
        && <Typography variant="description" sx={{ display: "block", mb: 1 }}>{offer.note}</Typography>}
      {/* Where the part stands at the very middle, the sides sharing what is left alike, whatever is on them */}
      {running ?? <Box sx={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", columnGap: 1 }}>
        <Box sx={{ minWidth: 0, display: "flex" }}>
          {previous && (
            <Button startIcon={<ArrowBackOutlined />} onClick={() => onGo(previous)}
              aria-label={`Back to ${previous.label}`} sx={{ minWidth: 0, maxWidth: "100%" }}>
              <Box component="span" sx={ONE_LINE}>{narrow ? "Back" : previous.label}</Box>
            </Button>
          )}
        </Box>
        <Box sx={{ display: "flex", justifyContent: "center" }}>
          {/* On a phone, an offered step takes the room it would have */}
          {at !== undefined && count > 1 && !(narrow && offer) && (
            <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
              {`${at + 1} of ${count}`}
            </Typography>
          )}
        </Box>
        {/* A note beside the buttons wraps, the buttons keeping to one line */}
        <Box sx={{ minWidth: 0, display: "flex", justifyContent: "flex-end",
          "& .MuiButton-root": { whiteSpace: "nowrap", flexShrink: 0 } }}>
          {ahead}
        </Box>
      </Box>}
    </Box>
  );
}
