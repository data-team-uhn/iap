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

import ArrowBackIcon from "@mui/icons-material/ArrowBackOutlined";
import ArrowForwardIcon from "@mui/icons-material/ArrowForwardOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesomeOutlined";
import { Box, Button, Stack, Typography } from "@mui/material";

import StepProgress from "@iap/frontend-commons/components/StepProgress";

import { PHASE_LABEL, READING_PHASES } from "../readingProgress";

import type { Part } from "./parts";
import type { DocumentReading, ReadingOffer } from "./useDocumentReading";

const ONE_LINE = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

const STEPS = READING_PHASES.map(phase => PHASE_LABEL[phase]);

const OFFERS: Record<ReadingOffer, { note: string; action: string }> = {
  read: { note: "The AI can suggest answers from it, for you to confirm.", action: "Read with AI" },
  goOn: { note: "The AI checked your document. It can now suggest answers from it.", action: "Go on reading" },
};

// How far the reading got, and a way to stop it
function ReadingProgress({ reading, narrow }: { reading: DocumentReading; narrow: boolean }) {
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: { xs: 1, md: 2 } }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, color: "assistant.main", flexShrink: 0 }}>
        <AutoAwesomeIcon sx={{ fontSize: "1.1rem" }} />
        {!narrow && <Typography variant="subtitle2" noWrap>AI reading</Typography>}
      </Stack>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <StepProgress steps={STEPS} activeStep={reading.activeStep} accent="assistant" />
      </Box>
      <Button color="error" onClick={reading.stop}>Stop</Button>
    </Stack>
  );
}

// The way through the submission, under the part shown: back, where this part stands, and on to the next,
// each named. After the last part comes the request's next step, such as sending it. A document's part first
// offers to have it read, which can be skipped. While it is read, its progress takes the place of the rest.
export default function PartNavigation({ parts, current, reading, offersReading, step, stepNote, narrow, onGo }: {
  parts: Part[];
  current: Part;
  reading: DocumentReading;
  // Whether the part shown is one to offer the reading on
  offersReading: boolean;
  step: ReactNode;
  // What stands between the submission and that step
  stepNote?: string;
  // On a phone the buttons say only which way they go, since the list above names the parts
  narrow: boolean;
  onGo: (part: Part) => void;
}) {
  const at = parts.indexOf(current);
  const previous = at > 0 ? parts[at - 1] : undefined;
  const next = parts.at(at + 1);
  const offered = offersReading ? reading.offer : undefined;
  const offer = offered && OFFERS[offered];

  const note = offer?.note ?? (next ? undefined : stepNote);
  const goOn = next
    ? (
      <Button
        variant="contained"
        endIcon={<ArrowForwardIcon />}
        onClick={() => onGo(next)}
        aria-label={`Next: ${next.label}`}
        sx={{ minWidth: 0, maxWidth: "100%" }}
      >
        <Box component="span" sx={ONE_LINE}>{narrow ? "Next" : `Next: ${next.label}`}</Box>
      </Button>
    )
    : step;

  return (
    <Box
      component="nav"
      aria-label="The way through the submission"
      data-tour="steps"
      sx={{
        px: 2,
        py: 1,
        flexShrink: 0,
        borderTop: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
        // Stuck to the edge of the screen, over the page's own padding
        ...narrow && { position: "sticky", bottom: "calc(-1 * var(--iap-content-gutter, 0px))", zIndex: 2 },
      }}
    >
      {reading.running
        ? <ReadingProgress reading={reading} narrow={narrow} />
        : (
          <>
            {narrow && note && <Typography variant="description" sx={{ mb: 1 }}>{note}</Typography>}
            {/* Where the part stands at the very middle, the sides sharing what is left alike */}
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", columnGap: 1 }}>
              <Box sx={{ minWidth: 0, display: "flex" }}>
                {previous && (
                  <Button
                    startIcon={<ArrowBackIcon />}
                    onClick={() => onGo(previous)}
                    aria-label={`Back to ${previous.label}`}
                    sx={{ minWidth: 0, maxWidth: "100%" }}
                  >
                    <Box component="span" sx={ONE_LINE}>{narrow ? "Back" : previous.label}</Box>
                  </Button>
                )}
              </Box>
              {/* On a phone, an offer or the last step takes the room this would have */}
              {parts.length > 1 && !(narrow && (offer || !next))
                ? (
                  <Typography variant="body2" noWrap sx={{ color: "text.secondary" }}>
                    {`${at + 1} of ${parts.length}`}
                  </Typography>
                )
                : <span />}
              <Stack
                direction="row"
                sx={{
                  minWidth: 0, justifyContent: "flex-end", alignItems: "center", gap: 1,
                  "& .MuiButton-root": { whiteSpace: "nowrap" },
                }}
              >
                {!narrow && note && <Typography variant="description" sx={{ textAlign: "end" }}>{note}</Typography>}
                {offered && offer
                  ? (
                    <>
                      {next && <Button onClick={() => onGo(next)}>Skip</Button>}
                      <Button
                        variant="contained"
                        startIcon={<AutoAwesomeIcon />}
                        onClick={() => reading.start(offered)}
                        sx={{ flexShrink: 0 }}
                      >
                        {offer.action}
                      </Button>
                    </>
                  )
                  : goOn}
              </Stack>
            </Box>
          </>
        )}
    </Box>
  );
}
