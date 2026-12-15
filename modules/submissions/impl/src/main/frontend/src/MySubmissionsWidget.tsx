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

import { useEffect, useMemo, useState, type ReactNode } from "react";

import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import { Box, Button, Link, Stack, Typography } from "@mui/material";
import { useNavigate } from "react-router";

import { AppBarTools } from "@iap/frontend-commons/appBarSlot";
import {
  GuidedTour, TOUR_AGAIN, TourButton, useTour, type TourStep,
} from "@iap/frontend-commons/components/GuidedTour";
import { useWidgetFill } from "@iap/frontend-commons/components/Widget";
import { howLongAgo } from "@iap/frontend-commons/dates";
import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";
import { MUTED_CELL } from "@iap/frontend-commons/entityGrid/gridStyle";
import { fetchEntityPage, type EntityRow, type PropertyFilter } from "@iap/frontend-commons/entityGrid/pagination";
import { getEntityTypeConfig, type EntityGridColumn } from "@iap/frontend-commons/entityGrid/registry";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import { capitalize } from "@iap/frontend-commons/words";

import NewSubmissionButton from "./NewSubmissionButton";
import StandingTile from "./StandingTile";
import SubmissionActions from "./SubmissionActions";
import { APPROVALS_COLUMN, SUBMISSION_TYPE, submissionTitle } from "./submissionGrid";

// The submissions the current user raised. The server resolves `@me`. `createdBy` is the person the
// engine acted for, while `jcr:createdBy` names the engine's service user.
const MY_SUBMISSIONS: PropertyFilter[] = [{ name: "createdBy", value: "@me" }];

interface Standing {
  tag: string;
  label: string;
  // Tinted while it counts any, as waiting on the person looking
  waiting: boolean;
}

// Where the current user's submissions stand, by their lifecycle tag, unless the extension says otherwise. Each
// count, chosen, lists only the submissions it counts. Waiting on the user are the ones the reviewers sent back.
const STANDINGS: Standing[] = [
  { tag: "draft", label: "Drafts", waiting: false },
  { tag: "changes-requested", label: "Waiting on you", waiting: true },
  { tag: "in-review", label: "In review", waiting: false },
  { tag: "approved", label: "Approved", waiting: false },
];

const SUBMISSIONS_HOMEPAGE = "/Submissions";

// The dashboard's guided tour, which this widget gives, the submissions being what the dashboard is about
const TOUR_STEPS: TourStep[] = [
  { target: "[data-tour='standings']", placement: "bottom-start", title: "Where submissions stand",
    text: "How many of your submissions stand where. Select one to list only those, and again to list them all." },
  { target: "[data-tour='new-submission']", placement: "bottom-end", title: "Start a submission",
    text: "Starts a new submission, or asks which kind first when there are several." },
  { target: "[data-tour='submissions']", placement: "top", title: "Submissions",
    text: "Every submission you started, the latest changed first. Select one to open it." },
  // On a narrow screen, the pull tab it is behind
  { target: "[data-tour='whats-new'], [data-tour='side-panel']", placement: "left-start", title: "What's new",
    text: "What happened lately to your submissions, such as a reviewer approving one or asking for changes. "
      + "Select an item to open its submission." },
  { target: "button[aria-label='Notifications']", placement: "bottom-end", title: "Notifications",
    text: "The same news, on every page. The number says how many you haven't read yet." },
  TOUR_AGAIN,
];

// The tour of an empty list, which has neither standings nor rows to point at: the way to start, and where news comes
const FIRST_TOUR_STEPS: TourStep[] = [
  { target: "[data-tour='start']", placement: "bottom-start", title: "Start a submission",
    text: "Starts your first submission. It shows up here, with every approval and question, as it moves." },
  ...TOUR_STEPS.slice(-3),
];

// One dashboard widget extension, as the dashboard hands it to the widget it renders.
type WidgetExtension = Record<string, unknown>;

function text(extension: WidgetExtension | undefined, key: string): string | undefined {
  const value = extension?.[key];
  return typeof value === "string" && value ? value : undefined;
}

// A multi-valued property, which a node holding a single value serves as a string
function texts(extension: WidgetExtension | undefined, key: string): string[] | undefined {
  const value = extension?.[key];
  if (typeof value === "string") {
    return [ value ];
  }
  return Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : undefined;
}

// The standings the extension names, labelled in the same order, and waiting as it says; this widget's own if it
// names none
function standingsOf(extension: WidgetExtension | undefined): Standing[] {
  const tags = texts(extension, "ext:standingTags");
  if (!tags) {
    return STANDINGS;
  }
  const labels = texts(extension, "ext:standingLabels") ?? [];
  const waiting = texts(extension, "ext:standingsWaiting") ?? [];
  return tags.map((tag, index) => ({ tag, label: labels[index] ?? tag, waiting: waiting.includes(tag) }));
}

// How long ago a submission was last changed, such as "2 hours ago"
const updatedAgo = (row: EntityRow): string => {
  const changed = row["jcr:lastModified"];
  return capitalize(howLongAgo(typeof changed === "string" ? changed : undefined, Date.now()));
};

interface MySubmissionsWidgetProps {
  extension?: WidgetExtension;
}

// The dashboard widget listing submissions, the most recently modified first, under how many of them stand where. It
// draws its own header, with the action for raising a submission on the title's line. The title and subtitle come
// from the extension, which sets `ext:widgetHideHeader`. The extension may also set:
// - `ext:scope`: `mine`, the submissions the current user raised, which is the default; or `submitted`, every
//   submission that stands where one of the standings says, which leaves out the drafts by not naming them. Only
//   the user's own come with the action for raising one, and with the dashboard's guided tour, started again from
//   the app bar.
// - `ext:standingTags`, `ext:standingLabels` and `ext:standingsWaiting`: the lifecycle tags counted, what each is
//   called, and those tinted while they count any, as waiting on the user.
// - `ext:schema`: the schema version every submission raised here follows, for an instance with one kind of
//   submission.
// - `ext:columns`: the columns shown, by field: the grid's own (`title`, `schemaVersion`, `tags`, `jcr:created`,
//   `jcr:lastModified`), then this widget's (`approvals`, `updated`, `submittedBy`, `actions`). Every one but
//   `updated` and `submittedBy` if absent.
// - `ext:hideToolbar`: leaves out the list's search box, filters and column choice.
// - `ext:emptyTitle` and `ext:emptyText`: a heading and a paragraph shown in place of the standings and the list
//   while there is nothing to list; the list's own empty message if absent. With `ext:startName`, the user's own
//   also come with a Start button, named for screen readers by it, raising the first, and a hint beside it,
//   `ext:startHint`. With `ext:readMoreURL`, a link to read more about the process follows. Everybody's are greeted
//   in the middle of the widget instead, under an icon, there being nothing to start.
function MySubmissionsWidget({ extension }: MySubmissionsWidgetProps) {
  const mine = text(extension, "ext:scope") !== "submitted";
  const standings = useMemo(() => standingsOf(extension), [ extension ]);
  const schemaVersion = text(extension, "ext:schema");
  // Bumped to have the grid read the listing again, after a deletion or a creation it cannot see
  const [ refreshToken, setRefreshToken ] = useState(0);
  const navigate = useNavigate();
  const doFetch = useAuthenticatedFetch();
  // Filling the widget's height, the list takes what the header and the standings leave, a page as long as it holds
  const filling = useWidgetFill();
  // The standing chosen, whose submissions alone are listed, and how many each standing counts. Every submission
  // listed is the same for no standing chosen, kept as null.
  const [ kept, setStanding ] = useStoredSetting<string | null>(
    mine ? "iap.dashboard.submissions.standing" : "iap.dashboard.submissions.submitted.standing", null,
    (value: unknown): value is string | null => value === null || standings.some(one => one.tag === value));
  const standing = kept ?? undefined;
  const [ counts, setCounts ] = useState<Record<string, number>>({});
  // How many there are to list at all, undefined until counted or when they cannot be
  const [ total, setTotal ] = useState<number>();
  // The tour shows once the standings are counted, so that it has them to point at
  const [ counted, setCounted ] = useState(false);
  const tour = useTour("dashboard");

  // What the list holds in a standing, or in all of them: the user's own, or every one standing where a standing says
  const standingKey = standings.map(one => one.tag).join(" ");
  const filtersFor = useMemo(() => (tag?: string): PropertyFilter[] => [
    ...mine ? MY_SUBMISSIONS : [],
    ...tag ? [{ name: "tags", value: tag }]
      : mine ? [] : standingKey.split(" ").map(one => ({ name: "tags", value: one, group: "standing" })),
  ], [ mine, standingKey ]);

  useEffect(() => {
    let current = true;
    const count = (tag?: string) => fetchEntityPage(doFetch, { homepage: SUBMISSIONS_HOMEPAGE, limit: 1,
      filters: filtersFor(tag) }).then(page => page.totalrows);
    void Promise.all([
      count().then(found => current && setTotal(found)).catch(() => undefined),
      Promise.all(standingKey.split(" ").map(tag => count(tag).then(found => [ tag, found ] as const)))
        .then(read => current && setCounts(Object.fromEntries(read)))
        // Counts that cannot be read are left out, the list still showing every submission
        .catch(() => undefined),
    ]).finally(() => current && setCounted(true));
    return () => {
      current = false;
    };
  }, [ doFetch, refreshToken, filtersFor, standingKey ]);
  const filters = useMemo(() => filtersFor(standing), [ filtersFor, standing ]);

  const extraColumns = useMemo(() => {
    const updated = getEntityTypeConfig(SUBMISSION_TYPE)?.columns.find(column => column.field === "jcr:lastModified");
    const available: Record<string, EntityGridColumn> = {
      approvals: APPROVALS_COLUMN,
      // The grid's own last modification, after the approvals, under a shorter name and told from now, with the full
      // date under the pointer
      ...updated && { updated: { ...updated, headerName: "Updated", sortable: true, width: 124,
        renderCell: params => (
          <span title={params.formattedValue as string}>{updatedAgo(params.row)}</span>
        ),
        cardValue: updatedAgo } },
      submittedBy: {
        field: "createdBy",
        headerName: "Submitted by",
        cellClassName: MUTED_CELL,
        flex: 1,
        minWidth: 140,
        sortable: true,
        cardSlot: "caption",
      },
      actions: {
        field: "__actions__",
        headerName: "Actions",
        width: 116,
        // Not a property of the entity, so there is nothing for the server to sort or filter on
        sortable: false,
        filterable: false,
        // The narrow-screen card opens the submission when tapped, so it carries no controls
        cardSlot: "omit",
        renderCell: params => (
          <SubmissionActions
            path={params.row["@path"] as string | undefined}
            title={submissionTitle(params.row)}
            onDeleted={() => setRefreshToken(current => current + 1)}
          />
        ),
      },
    };
    const named = texts(extension, "ext:columns") ?? [ "approvals", "actions" ];
    return named.flatMap(name => available[name] ?? []);
  }, [ extension ]);
  // The grid's own columns among those named, all of them if none are
  const shownColumns = useMemo(() => {
    const named = texts(extension, "ext:columns");
    return named?.filter(name => ![ "approvals", "updated", "submittedBy", "actions" ].includes(name));
  }, [ extension ]);

  // The grid reads the listing again whether or not there is a submission to open
  const created = (path: string) => {
    setRefreshToken(current => current + 1);
    if (path) {
      // Straight into the editor: a request that was just raised has nothing in it yet, and the only
      // thing anybody opens it for is to start filling it in.
      void navigate(`${path}.edit`);
    }
  };

  const emptyTitle = text(extension, "ext:emptyTitle");
  const startName = text(extension, "ext:startName");
  const empty = total === 0 && emptyTitle !== undefined;
  let content: ReactNode;
  if (empty && !mine) {
    content = (
      <Stack spacing={1.5} sx={{ flex: 1, alignItems: "center", justifyContent: "center", px: 2, py: 6,
        textAlign: "center" }}>
        <DescriptionOutlinedIcon aria-hidden sx={{ fontSize: 44, color: "text.disabled" }} />
        <Typography variant="h6" component="p" sx={{ color: "text.primary", fontWeight: "fontWeightMedium" }}>
          {emptyTitle}
        </Typography>
        { text(extension, "ext:emptyText") && (
          <Typography variant="description" sx={{ maxWidth: "30rem" }}>{text(extension, "ext:emptyText")}</Typography>
        ) }
      </Stack>
    );
  } else if (empty) {
    const readMore = text(extension, "ext:readMoreURL");
    content = (
      // Paper with a little of the page's gray in it, set apart from the widget without leaving it
      <Stack spacing={2.5} sx={theme => ({ p: 4, border: 1, borderStyle: "dashed", borderColor: "divider", borderRadius: 2,
        bgcolor: `color-mix(in srgb, ${theme.vars?.palette.background.default ?? theme.palette.background.default} 25%, `
          + `${theme.vars?.palette.background.paper ?? theme.palette.background.paper})` })}>
        <Stack spacing={1} sx={{ maxWidth: "40rem" }}>
          <Typography variant="h5" component="p" sx={{ color: "primary.main", fontWeight: "fontWeightMedium" }}>
            {emptyTitle}
          </Typography>
          { text(extension, "ext:emptyText") && (
            <Typography variant="body1">{text(extension, "ext:emptyText")}</Typography>
          ) }
        </Stack>
        { startName && (
          <Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Box data-tour="start">
              <NewSubmissionButton onCreated={created} schemaVersion={schemaVersion} start name={startName} />
            </Box>
            { text(extension, "ext:startHint") && (
              <Typography variant="body2" sx={{ color: "text.secondary" }}>{text(extension, "ext:startHint")}</Typography>
            ) }
          </Stack>
        ) }
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          { readMore && (
            <Link href={readMore} variant="body2" sx={{ fontWeight: "fontWeightMedium", pr: 1 }}>
              Read more about the process
            </Link>
          ) }
          <Button variant="outlined" size="small" onClick={tour.start}>Take the tour</Button>
        </Stack>
      </Stack>
    );
  } else {
    content = (
      <>
        {Object.keys(counts).length > 0 && (
          <Box data-tour="standings" role="group" aria-label="Where the submissions stand" sx={{ display: "grid",
            gap: 1.5, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))",
              sm: `repeat(${standings.length}, minmax(0, 1fr))` } }}>
            {standings.map(one => (
              <StandingTile key={one.tag} label={one.label} count={counts[one.tag] ?? 0} chosen={standing === one.tag}
                warning={one.waiting} onChoose={() => setStanding(standing === one.tag ? null : one.tag)} />
            ))}
          </Box>
        )}
        <Box data-tour="submissions" sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
          <EntityDataGrid
            entityType={SUBMISSION_TYPE}
            filters={filters}
            shownColumns={shownColumns}
            extraColumns={extraColumns}
            refreshToken={refreshToken}
            hideToolbar={extension?.["ext:hideToolbar"] === true}
            frameRows={extension?.["ext:hideToolbar"] === true}
            emptyMessage="No submissions"
            noResultsMessage="No matching submissions"
            height={filling ? "100%" : undefined}
            autoPageSize={filling}
          />
        </Box>
      </>
    );
  }

  return (
    <Stack spacing={2} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
      {/* The title and the action share a line, with the subtitle under the title */}
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          {/* Only when there is one, since a screen reader announces an empty heading */}
          { text(extension, "ext:name") && (
            <Typography variant="h6">{text(extension, "ext:name")}</Typography>
          ) }
          { text(extension, "ext:subtitle") && (
            <Typography variant="description">{text(extension, "ext:subtitle")}</Typography>
          ) }
        </Box>
        {/* Not beside the Start button of an empty list, which raises the same */}
        { mine && !(empty && startName) && (
          <Box data-tour="new-submission" sx={{ flexShrink: 0 }}>
            <NewSubmissionButton onCreated={created} schemaVersion={schemaVersion} />
          </Box>
        ) }
      </Box>
      {content}
      { mine && (
        <>
          <AppBarTools><TourButton onClick={tour.start} /></AppBarTools>
          {/* An empty list is toured only on request, the Start button being all there is to do */}
          <GuidedTour steps={empty ? FIRST_TOUR_STEPS : TOUR_STEPS} open={tour.open(counted && !empty)}
            onClose={tour.finish} />
        </>
      ) }
    </Stack>
  );
}

export default MySubmissionsWidget;
