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

import { useEffect, useMemo, useState } from "react";

import { Box, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";

import GroupChip from "@iap/frontend-commons/components/GroupChip";
import {
  GuidedTour, TOUR_AGAIN, TourButton, useTour, type TourStep,
} from "@iap/frontend-commons/components/GuidedTour";
import { useWidgetFill } from "@iap/frontend-commons/components/Widget";
import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";
import {
  type DescendantFilter, type EntityRow, fetchEntityPage, type PropertyFilter,
} from "@iap/frontend-commons/entityGrid/pagination";
import type { EntityGridColumn } from "@iap/frontend-commons/entityGrid/registry";
import { usePublishedPageContext } from "@iap/frontend-commons/pageContext";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";

import { APPROVAL_TAGS, approvedType } from "./ApprovedStudiesWidget";
import {
  OPEN_TASK, respondTask, reviewingGroups, useCommentColumns, useMyApprovalsLabelled,
} from "./MyReviewQueueWidget";
import { StandingTile } from "./MySubmissionsWidget";
import { CHAIR_GROUP } from "./review/chairReview";
import { groupShortName } from "./review/reviewData";
import { clockOf, getCountdown } from "./review/reviewModel";
import { reviewQueueType } from "./review/reviewQueueGrid";
import { useCurrentUser, useMyGroups } from "./review/useCurrentUser";

// PRETOTYPE. The reviewer's dashboard widget: where their group's reviews stand, as tiles over one list. With no tile
// chosen, the list holds everything the group still has to decide, saying who each one waits on: the group, the
// study team answering it, or the REB's Chair. A tile lists only what it counts; Approved lists what the group
// decided, with its own columns. Its header is its own, for the tiles to sit under the title.

// The REB's Chair's task deciding a letter, as the demo's workflow names it
const CHAIR_TASK = "chairReview";
const REB_GROUP = "reb-reviewers";
// How many of a tile's submissions are read to tell who each waits on, more than a group has open at once
const READ_AT_MOST = 500;
const WEEK_DAYS = 7;

type Standing = "review" | "team" | "chair";
type Tile = Standing | "approved";

// PRETOTYPE: the tile chosen is kept in this browser, none kept as null
const isTile = (value: unknown): value is Tile | null => value === null
  || [ "review", "team", "chair", "approved" ].includes(value as string);

type WidgetExtension = Record<string, unknown>;

const text = (extension: WidgetExtension | undefined, key: string) =>
  typeof extension?.[key] === "string" ? extension[key] : undefined;

// The submissions with an open task meeting any of the conditions
const openTask = (who: PropertyFilter[]): DescendantFilter => ({
  type: "wf:TaskInstance",
  filters: [ ...who.map(one => ({ ...one, group: "who" })), ...OPEN_TASK ],
});

// The submissions a filter matches, as many as a group has open, or none while there is nothing to ask
function useListed(filter: DescendantFilter | undefined): EntityRow[] | undefined {
  const doFetch = useAuthenticatedFetch();
  const [ rows, setRows ] = useState<EntityRow[]>();
  const key = JSON.stringify(filter);
  useEffect(() => {
    if (!filter) {
      return undefined;
    }
    let current = true;
    void fetchEntityPage(doFetch, { homepage: "/Submissions", limit: READ_AT_MOST, childFilter: filter })
      .then(page => current && setRows(page.rows))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [ doFetch, key ]); // eslint-disable-line react-hooks/exhaustive-deps
  return rows;
}

// How many submissions carry a tag
function useTagged(tag: string | undefined): number | undefined {
  const doFetch = useAuthenticatedFetch();
  const [ count, setCount ] = useState<number>();
  useEffect(() => {
    if (!tag) {
      return undefined;
    }
    let current = true;
    void fetchEntityPage(doFetch, { homepage: "/Submissions", limit: 1, filters: [ { name: "tags", value: tag } ] })
      .then(page => current && setCount(page.totalrows))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [ doFetch, tag ]);
  return count;
}

const pathsOf = (rows: EntityRow[] | undefined) => new Set((rows ?? []).map(row => String(row["@path"])));

// How many of the group's own reviews are overdue, and how many more are due within the week
function urgency(rows: EntityRow[] | undefined, approval: string): string | undefined {
  const days = (rows ?? []).map(row => getCountdown(clockOf(row, approval).due, clockOf(row, approval).pausedAt)?.days)
    .filter((one): one is number => one !== undefined);
  const overdue = days.filter(one => one < 0).length;
  const soon = days.filter(one => one >= 0 && one <= WEEK_DAYS).length;
  const said = [ overdue > 0 && `${overdue} overdue`, soon > 0 && `${soon} due this week` ].filter(Boolean);
  return said.length > 0 ? said.join(" · ") : undefined;
}

function ReviewsWidget({ extension }: { extension?: WidgetExtension }) {
  const me = useCurrentUser();
  const groups = useMyGroups(me);
  const approvals = useMyApprovalsLabelled(groups);
  const filling = useWidgetFill();
  const [ kept, setChosen ] = useStoredSetting<Tile | null>("iap.dashboard.reviews.standing", null, isTile);
  const commentColumns = useCommentColumns(me, groups);
  // PRETOTYPE: the dashboard's tour, shown once the group's reviews are counted, started again from the app bar, or on
  // a phone from beside the title
  const tour = useTour("reviewer-dashboard");
  const narrow = useMediaQuery(useTheme().breakpoints.down("md"));
  usePublishedPageContext(useMemo(() => ({ tools: <TourButton onClick={tour.start} /> }), [ tour.start ]));

  // PRETOTYPE: a reviewer reviews for one group, whose first approval names it and keeps its clock
  const approval = approvals?.[0];
  const groupName = approval ? groupShortName(approval.label) : "";
  const isChair = groups.includes(CHAIR_GROUP);
  const withChair = groups.includes(REB_GROUP) || isChair;
  const filters = useMemo(() => {
    const reviewing = reviewingGroups(groups);
    if (!approvals || reviewing.length === 0) {
      return undefined;
    }
    const review = reviewing.map(group => ({ name: "performers", value: group }));
    const team = approvals.map(one => ({ name: "taskDefinitionId", value: respondTask(one.name) }));
    const chair = withChair ? [ { name: "taskDefinitionId", value: CHAIR_TASK } ] : [];
    return { review: openTask(review), team: openTask(team), chair: withChair ? openTask(chair) : undefined,
      everything: openTask([ ...review, ...team, ...chair ]) };
  }, [ groups, approvals, withChair ]);
  const reviewRows = useListed(filters?.review);
  const teamRows = useListed(filters?.team);
  const chairRows = useListed(filters?.chair);
  const approvedTag = approval && APPROVAL_TAGS[approval.name];
  const approvedCount = useTagged(approvedTag);

  // Who each submission waits on, told apart by the tile counting it
  const waitingColumn: EntityGridColumn = useMemo(() => {
    const ours = pathsOf(reviewRows);
    const team = pathsOf(teamRows);
    const chair = pathsOf(chairRows);
    const on = (path: string) => (ours.has(path) ? groupName : team.has(path) ? "Study team"
      : chair.has(path) ? "Chair" : "");
    return {
      field: "__waitingOn__", headerName: "Waiting on", width: 140, sortable: false, filterable: false,
      cardSlot: "badge",
      renderCell: params => {
        const who = on(String(params.row["@path"]));
        return who && <Stack sx={{ justifyContent: "center", height: "100%" }}><GroupChip label={who} /></Stack>;
      },
      cardValue: row => <GroupChip label={on(String(row["@path"]))} />,
    };
  }, [ reviewRows, teamRows, chairRows, groupName ]);

  const queueType = useMemo(() => approval && reviewQueueType(approval.name, true), [ approval ]);
  const approvedList = useMemo(() => approval && approvedTag ? approvedType(approval.name) : undefined,
    [ approval, approvedTag ]);
  if (!filters || !approval || !queueType) {
    return null;
  }

  const tiles = [
    { key: "review" as const, label: "To review", count: reviewRows?.length, detail: urgency(reviewRows, approval.name) },
    { key: "team" as const, label: "With the study team", count: teamRows?.length },
    ...withChair ? [ { key: "chair" as const, label: isChair ? "Letters to check" : "With the Chair",
      count: chairRows?.length } ] : [],
    ...approvedList ? [ { key: "approved" as const, label: "Approved", count: approvedCount } ] : [],
  ];
  // A tile kept that this reader has not, such as another group's, chooses none
  const chosen = tiles.find(tile => tile.key === kept)?.key;
  const said = {
    review: "Waiting on your group",
    team: "Sent back by your group, waiting on the study team",
    chair: isChair ? "Letters waiting for you to check" : "Letters the Chair is checking",
    approved: "Approved by your group",
  };
  const caption = chosen ? said[chosen] : "Everything your group still has to decide";
  const tourSteps: TourStep[] = [
    { target: "[data-tour='review-standings']", placement: "bottom-start", title: "Where your group's reviews stand",
      text: `How many studies wait on your group, are back with the study team${withChair ? ", are with the Chair"
        : ""}, or are approved. The orange line says how many are overdue or due this week. Select a tile to list `
        + "only those, and again to list everything." },
    { target: "[data-tour='review-list']", placement: "top", title: "Everything still to decide",
      text: "Every study your group still has to decide, the most urgent first. Waiting on says who has it now. "
        + "Your private comments and those the reviewers share show beside each. Select a study to open its review." },
    { target: "[data-tour='whats-new']", placement: "left-start", title: "What's new",
      text: `What happened lately to the studies you review, such as a new study for your group${isChair
        ? ", a letter waiting for you to check" : ""} or a study team answering. Select an item to open its study.` },
    { target: "button[aria-label='Notifications']", placement: "bottom-end", title: "Notifications",
      text: "The same news, on every page. The number says how many you haven't read yet." },
    TOUR_AGAIN,
  ];
  const title = text(extension, "ext:name");
  const subtitle = text(extension, "ext:subtitle");
  const height = filling ? "100%" : 560;
  return (
    <Stack spacing={1} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {title && <Typography variant="h6">{title}</Typography>}
          {subtitle && <Typography variant="description">{subtitle}</Typography>}
        </Box>
        {narrow && <TourButton onClick={tour.start} />}
      </Box>
      <Box data-tour="review-standings" role="group" aria-label="Where your group's reviews stand" sx={{ display: "grid",
        gap: 1, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: `repeat(${tiles.length}, minmax(0, 1fr))` } }}>
        {tiles.map(tile => (
          <StandingTile key={tile.key} label={tile.label} count={tile.count ?? 0} detail={tile.detail}
            chosen={chosen === tile.key} onChoose={() => setChosen(chosen === tile.key ? null : tile.key)} />
        ))}
      </Box>
      <Typography variant="subtitle2" component="h3" sx={{ pt: 0.5 }}>{caption}</Typography>
      <Box data-tour="review-list" sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
        {chosen === "approved" && approvedList && approvedTag ? (
          <EntityDataGrid key="approved" entityType={approvedList} filters={[ { name: "tags", value: approvedTag } ]}
            height={height} autoPageSize={filling} emptyMessage="Nothing approved yet"
            noResultsMessage="No matching studies" searchLabel="Search the approved studies" />
        ) : (
          <EntityDataGrid key={chosen ?? "everything"} entityType={queueType}
            childFilter={chosen && chosen !== "approved" ? filters[chosen] : filters.everything}
            extraColumns={chosen ? commentColumns : [ waitingColumn, ...commentColumns ]}
            height={height} autoPageSize={filling} emptyMessage={chosen ? "Nothing here" : "Nothing to decide"}
            noResultsMessage="No matching submissions" searchLabel="Search these submissions" />
        )}
      </Box>
      <GuidedTour steps={tourSteps} open={tour.open(reviewRows !== undefined)} onClose={tour.finish} />
    </Stack>
  );
}

export default ReviewsWidget;
