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

// PRETOTYPE. The dashboard widget listing the REB's Letters of Review waiting on its Chair: the Chair's list of
// letters to check, and where the REB's coordinators see which of theirs wait. Each opens on the letter.

import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";
import { type EntityGridColumn, registerEntityType } from "@iap/frontend-commons/entityGrid/registry";

import { chairLink, WITH_CHAIR } from "./review/chairReview";
import Countdown from "./review/Countdown";
import { useCurrentUser, useMyGroups } from "./review/useCurrentUser";

const TYPE = "sub/Submission/withChair";

const columns: EntityGridColumn[] = [
  { field: "identifier", headerName: "ID", width: 110, cardSlot: "caption" },
  { field: "title", headerName: "Title", flex: 2, minWidth: 200, cardSlot: "title",
    cardValue: row => (row.title as string | undefined) ?? (row["@name"] as string | undefined) },
  { field: "pi", headerName: "PI", flex: 1, minWidth: 150, cardSlot: "caption" },
  { field: "reviewDue", headerName: "Time left", width: 150, type: "dateTime", filterable: false,
    valueGetter: value => (typeof value === "string" ? new Date(value) : null), cardSlot: "badge",
    renderCell: params => <Countdown due={params.row.reviewDue} pausedAt={params.row.reviewPausedAt} brief />,
    cardValue: row => <Countdown due={row.reviewDue} pausedAt={row.reviewPausedAt} brief /> },
];

registerEntityType(TYPE, {
  homepage: "/Submissions",
  columns,
  defaultSort: { field: "reviewDue", sort: "asc" },
  rowLink: row => (typeof row["@path"] === "string" ? chairLink("", row["@path"]) : undefined),
});

function ChairLettersWidget() {
  const me = useCurrentUser();
  const groups = useMyGroups(me);
  if (!groups.includes("reb-reviewers")) {
    return null;
  }
  return (
    <EntityDataGrid
      entityType={TYPE}
      filters={[ { name: "tags", value: WITH_CHAIR } ]}
      pageSize={10}
      pageSizeOptions={[10, 25, 50]}
      height={360}
      emptyMessage="No letters are with the Chair"
      noResultsMessage="No matching letters"
      searchLabel="Search the letters with the Chair"
    />
  );
}

export default ChairLettersWidget;
