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

import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import LibraryBooksOutlined from "@mui/icons-material/LibraryBooksOutlined";
import MailOutlined from "@mui/icons-material/MailOutlined";
import RadioButtonUncheckedOutlined from "@mui/icons-material/RadioButtonUncheckedOutlined";
import RateReviewOutlined from "@mui/icons-material/RateReviewOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import { Box, ButtonBase, LinearProgress, Link, Stack, Typography } from "@mui/material";

import TagChip from "@iap/tags/TagChip";

import { KindCount } from "./noteIcons";
import { isAnswered, SEVERITIES, wordingOf, type ReviewNote } from "./reviewData";

import type { RiskReview } from "./ReviewPanel";

// PRETOTYPE. Where the whole review stands, first thing over the whole workspace: how many risks are considered, the
// group's issues by what they are, what the AI found that is still open, what the issue library holds that nobody
// raised, and what goes to the study team; each risk as a tile saying the same of it; and what is left before sending.
// Everything leads to where it is listed.

// What an issue is, as its heading says on a card: a required change by its severity, else a suggestion or a question
const KINDS = [ ...SEVERITIES, "suggestion", "question" ] as const;
const kindOf = (issue: ReviewNote) => (issue.nature === undefined || issue.nature === "required-change"
  ? issue.severity ?? "medium" : issue.nature);

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export default function ReviewSummary({ risks, unfiled, issuesName, openFindings, settledFindings, libraryOpen,
  together, onEntry, onRisk, onLetter }: {
  risks: RiskReview[];
  unfiled: ReviewNote[];
  issuesName: string;
  openFindings: number;
  settledFindings: number;
  // The issue library's questions nobody has raised; none when the group has no library
  libraryOpen?: number;
  // PRETOTYPE: whether the group's issues go to the study team together, as a letter or an email
  together: boolean;
  // Going to one of the review's pages, as its list does
  onEntry: (entry: "ai" | "library" | "all") => void;
  onRisk: (path: string) => void;
  // The letter, for a group that writes one; else the issues
  onLetter?: () => void;
}) {
  const issues = [ ...risks.flatMap(one => one.issues), ...unfiled ];
  const open = issues.filter(issue => !issue.done);
  const considered = risks.filter(one => one.considered).length;
  const kinds = KINDS.map(kind => ({ kind, count: open.filter(issue => kindOf(issue) === kind).length }))
    .filter(({ count }) => count > 0);
  const required = kinds.filter(({ kind }) => (SEVERITIES as readonly string[]).includes(kind))
    .reduce((sum, { count }) => sum + count, 0);
  // PRETOTYPE: what goes to the study team is drawn from the group's open issues not yet sent nor asked of them
  const toTeam = open.filter(issue => !issue.sent && !issue.asked);
  const leftOut = toTeam.filter(issue => issue.leftOutBy).length;
  const reworded = toTeam.filter(issue => !issue.leftOutBy && wordingOf(issue).reword).length;
  const unsent = open.filter(issue => issue.nature === "question" && !issue.sent && !issue.asked).length;
  const firstUnconsidered = risks.find(one => !one.considered);
  // PRETOTYPE: the points the study team answered, for the group to resolve or follow up
  const toCheck = open.filter(isAnswered).length;
  const left = [
    toCheck > 0 && { text: `${plural(toCheck, "answer")} from the study team to resolve or follow up`,
      onClick: onLetter ?? (() => onEntry("all")) },
    firstUnconsidered && { text: `${plural(risks.length - considered, "risk")} not yet considered`,
      onClick: () => onRisk(firstUnconsidered.topic.path) },
    openFindings > 0 && { text: `${plural(openFindings, "AI finding")} to raise as an issue or dismiss`,
      onClick: () => onEntry("ai") },
    unsent > 0 && { text: `${plural(unsent, "question")} not yet sent to the study team`,
      onClick: () => onEntry("all") },
  ].filter(Boolean) as { text: string; onClick: () => void }[];

  return (
    <Stack spacing={3}>
      <Typography variant="h6" component="h3">Summary</Typography>
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))" }}>
        <Tile label="Risks considered" colour="primary.main" icon={<TaskAltOutlined />}
          onClick={firstUnconsidered ? () => onRisk(firstUnconsidered.topic.path) : undefined}
          value={`${considered} of ${risks.length}`}>
          <LinearProgress variant="determinate" value={risks.length ? considered / risks.length * 100 : 0}
            aria-label="Risks considered" sx={{ borderRadius: 1, mt: 0.5 }} />
        </Tile>
        <Tile label={issuesName} colour="issue.main" icon={<RateReviewOutlined />} value={open.length}
          onClick={() => onEntry("all")}>
          {kinds.length > 0 && (
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 0.5 }}>
              {/* PRETOTYPE: the required changes counted, then how important they are, then the other kinds */}
              {required > 0 && (
                <Stack direction="row" sx={{ alignItems: "center", gap: 0.25 }}>
                  <TagChip tags={[ "required-change" ]} category="issue-kind" />
                  {required > 1 && <Typography variant="caption">×{required}</Typography>}
                </Stack>
              )}
              {kinds.map(({ kind, count }) => (
                <Stack key={kind} direction="row" sx={{ alignItems: "center", gap: 0.25 }}>
                  <TagChip tags={[ kind ]} category={(SEVERITIES as readonly string[]).includes(kind) ? "severity"
                    : "issue-kind"} />
                  {count > 1 && <Typography variant="caption">×{count}</Typography>}
                </Stack>
              ))}
            </Stack>
          )}
        </Tile>
        <Tile label="Open AI findings" colour="assistant.main" icon={<AutoAwesomeOutlined />} value={openFindings}
          onClick={() => onEntry("ai")} note={settledFindings > 0 ? `${settledFindings} settled` : undefined} />
        {libraryOpen !== undefined && (
          <Tile label="Issue library" colour="primary.main" icon={<LibraryBooksOutlined />}
            value={libraryOpen} note="not raised" onClick={() => onEntry("library")} />
        )}
        {together && (
          <Tile label="In the review" colour="issue.main" icon={<MailOutlined />} value={toTeam.length - leftOut}
            onClick={onLetter ?? (() => onEntry("all"))}
            note={[ reworded > 0 && `${reworded} reworded`, leftOut > 0 && `${leftOut} not included` ].filter(Boolean)
              .join(" · ") || undefined} />
        )}
      </Box>

      <Stack spacing={0.75}>
        <Typography variant="subtitle2" component="h4">Left to do</Typography>
        {left.length === 0 ? (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Nothing left. Every risk is considered and every AI finding settled.
          </Typography>
        ) : (
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {left.map(item => (
              <Typography key={item.text} component="li" variant="body2">
                <Link component="button" variant="body2" onClick={item.onClick} sx={{ textAlign: "start" }}>
                  {item.text}
                </Link>
              </Typography>
            ))}
          </Box>
        )}
      </Stack>
      <Stack spacing={1}>
        <Typography variant="subtitle2" component="h4">Risks to consider</Typography>
        <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: "repeat(auto-fill, minmax(min(220px, 100%), 1fr))" }}>
          {risks.map(one => <RiskTile key={one.topic.path} risk={one} onClick={() => onRisk(one.topic.path)} />)}
        </Box>
      </Stack>

    </Stack>
  );
}

// One figure of the review, in its source's colour, leading to where it is listed
function Tile({ label, value, note, colour, icon, onClick, children }: {
  label: string;
  value: ReactNode;
  note?: string;
  colour: string;
  icon: ReactNode;
  onClick?: () => void;
  children?: ReactNode;
}) {
  return (
    <ButtonBase onClick={onClick} disabled={!onClick}
      sx={{ flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start", textAlign: "start", p: 1.5, border: 1, borderColor: "divider", borderRadius: 1,
        borderTop: 3, borderTopColor: colour, bgcolor: "background.paper", "&:hover": { bgcolor: "action.hover" } }}>
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75, color: colour, "& svg": { fontSize: "1.1rem" } }}>
        {icon}
        <Typography variant="body2" sx={{ fontWeight: "fontWeightMedium" }}>{label}</Typography>
      </Stack>
      <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, mt: 0.5 }}>
        <Typography variant="h5" component="span">{value}</Typography>
        {note && <Typography variant="caption" sx={{ color: "text.secondary" }}>{note}</Typography>}
      </Stack>
      {children}
    </ButtonBase>
  );
}

// A risk at a glance: whether considered, and what was raised under it
function RiskTile({ risk, onClick }: { risk: RiskReview; onClick: () => void }) {
  const counts = ([ [ "aiIssue", risk.aiOpen.length ], [ "contradiction", risk.mismatches.length ],
    [ "issue", risk.issues.length ] ] as const).filter(([ , count ]) => count > 0);
  return (
    <ButtonBase onClick={onClick}
      sx={{ justifyContent: "flex-start", alignItems: "flex-start", gap: 1, textAlign: "start", px: 1.25, py: 1,
        border: 1, borderColor: "divider", borderRadius: 1,
        bgcolor: risk.considered ? "background.muted" : "background.paper", "&:hover": { bgcolor: "action.hover" } }}>
      {risk.considered
        ? <CheckCircleOutlined titleAccess="Considered" sx={{ fontSize: "1.1rem", color: "success.main", mt: 0.125 }} />
        : <RadioButtonUncheckedOutlined titleAccess="Not yet considered"
          sx={{ fontSize: "1.1rem", color: "text.disabled", mt: 0.125 }} />}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ color: risk.considered ? "text.secondary" : "text.primary" }}>
          {risk.topic.label}
        </Typography>
        {counts.length > 0 && (
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
            {counts.map(([ kind, count ]) => <KindCount key={kind} kind={kind} count={count} />)}
          </Stack>
        )}
      </Box>
    </ButtonBase>
  );
}
