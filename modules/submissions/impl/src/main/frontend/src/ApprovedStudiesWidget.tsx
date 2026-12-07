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
// PRETOTYPE. The dashboard widget listing the studies the reviewer's group approved, or, consulting for the
// approving groups, finished reviewing: by the tag its approval leaves on them, those whose approval ends soonest
// first, where the group's approval ends, as the REB's does, so renewals come up in time.

import { useMemo, useState } from "react";

import { Chip, Stack, Typography } from "@mui/material";

import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";
import { type EntityGridColumn, registerEntityType } from "@iap/frontend-commons/entityGrid/registry";
import TagChip from "@iap/tags/TagChip";

import { useMyApprovals } from "./MyReviewQueueWidget";
import { useCurrentUser, useMyGroups } from "./review/useCurrentUser";

// PRETOTYPE: the tag each approval leaves on a submission, as the demo's workflow sets them
export const APPROVAL_TAGS: Partial<Record<string, string>> = { reb: "reb-approved", digitalReview: "digital-approved",
  deptHead: "dept-head-approved", cta: "cta-approved", rqi: "rqi-reviewed", lmp: "lmp-reviewed",
  jdmi: "jdmi-reviewed", crdac: "crdac-reviewed", healthProfessions: "health-professions-reviewed" };

// How close to its end an approval is said to be ending soon
const SOON_DAYS = 60;
const DAY = 24 * 60 * 60 * 1000;

const dateOf = (value: unknown) => (typeof value === "string" ? new Date(value) : null);
const shortDate = (date: Date) => date.toLocaleDateString(undefined, { day: "numeric", month: "short",
  year: "numeric" });

// When an approval ends, and, near or past it, how soon
function Ending({ value }: { value: unknown }) {
  // Now as the cell is first drawn, which is near enough for days
  const [ now ] = useState(() => Date.now());
  const until = dateOf(value);
  if (!until) {
    return null;
  }
  const days = Math.ceil((until.getTime() - now) / DAY);
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1, height: "100%" }}>
      <Typography variant="body2">{shortDate(until)}</Typography>
      {days < 0 && <Chip size="small" color="error" variant="outlined" label="Ended" />}
      {days >= 0 && days <= SOON_DAYS && (
        <Chip size="small" color="warning" variant="outlined" label={days === 0 ? "Ends today" : `${days} days left`} />
      )}
    </Stack>
  );
}

// The listing of one approval's studies, registered the first time it is asked for
export function approvedType(approval: string): string {
  const type = `sub/Submission/approved/${approval}`;
  const columns: EntityGridColumn[] = [
    { field: "identifier", headerName: "ID", width: 110, cardSlot: "caption" },
    { field: "title", headerName: "Title", flex: 2, minWidth: 200, cardSlot: "title",
      cardValue: row => (row.title as string | undefined) ?? (row["@name"] as string | undefined) },
    { field: "pi", headerName: "PI", flex: 1, minWidth: 150, cardSlot: "caption" },
    { field: `${approval}ApprovedAt`, headerName: "Approved on", width: 140, type: "dateTime", filterable: false,
      valueGetter: value => dateOf(value), valueFormatter: (value: Date | null) => (value ? shortDate(value) : ""),
      cardSlot: "caption" },
    { field: `${approval}ApprovedUntil`, headerName: "Valid until", width: 210, type: "dateTime", filterable: false,
      valueGetter: value => dateOf(value), cardSlot: "row",
      renderCell: params => <Ending value={params.row[`${approval}ApprovedUntil`]} />,
      cardValue: row => <Ending value={row[`${approval}ApprovedUntil`]} /> },
    // Every group's approval so far, so where the study stands is seen at once
    { field: "tags", headerName: "Approvals", flex: 1.5, minWidth: 200, sortable: false, filterable: false,
      renderCell: params => (
        <Stack direction="row" sx={{ alignItems: "center", height: "100%" }}>
          <TagChip tags={params.row.tags} category="approval" />
        </Stack>
      ), cardSlot: "badge" },
  ];
  registerEntityType(type, {
    homepage: "/Submissions",
    columns,
    // Those ending soonest first, where approvals end; the latest approved first otherwise
    defaultSort: approval === "reb" ? { field: `${approval}ApprovedUntil`, sort: "asc" }
      : { field: `${approval}ApprovedAt`, sort: "desc" },
    rowLink: row => (typeof row["@path"] === "string" ? `${row["@path"]}.review` : undefined),
  });
  return type;
}

function ApprovedStudiesWidget() {
  const me = useCurrentUser();
  const groups = useMyGroups(me);
  const approvals = useMyApprovals(groups);
  // PRETOTYPE: a reviewer reviews for one group, whose first approval with a tag is listed
  const approval = approvals?.find(one => APPROVAL_TAGS[one] !== undefined);
  const tag = approval && APPROVAL_TAGS[approval];
  const type = useMemo(() => approval && approvedType(approval), [ approval ]);
  if (!tag || !type) {
    return null;
  }
  return (
    <EntityDataGrid
      entityType={type}
      filters={[ { name: "tags", value: tag } ]}
      pageSize={10}
      pageSizeOptions={[10, 25, 50]}
      height={480}
      emptyMessage="Nothing approved yet"
      noResultsMessage="No matching studies"
      searchLabel="Search the approved studies"
    />
  );
}

export default ApprovedStudiesWidget;
