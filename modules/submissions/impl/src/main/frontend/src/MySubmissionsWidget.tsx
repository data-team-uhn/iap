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

import AddIcon from "@mui/icons-material/Add";
import { Box, Button, ButtonBase, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useNavigate } from "react-router";

import {
  GuidedTour, TOUR_AGAIN, TourButton, useTour, type TourStep,
} from "@iap/frontend-commons/components/GuidedTour";
import { useNotice } from "@iap/frontend-commons/components/NoticeSnackbar";
import { useWidgetFill } from "@iap/frontend-commons/components/Widget";
import EntityDataGrid from "@iap/frontend-commons/entityGrid/EntityDataGrid";
import { fetchEntityPage, type PropertyFilter } from "@iap/frontend-commons/entityGrid/pagination";
import type { EntityGridColumn } from "@iap/frontend-commons/entityGrid/registry";
import { usePublishedPageContext } from "@iap/frontend-commons/pageContext";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import TagChip from "@iap/tags/TagChip";

import NewSubmissionDialog, { createSubmission } from "./NewSubmissionDialog";
import SubmissionActions from "./SubmissionActions";
import { SUBMISSION_TYPE, submissionTitle } from "./submissionGrid";
import { useSchemas } from "./useSchemas";

// The submissions the current user raised. The server resolves `@me`. `createdBy` is the person the
// engine acted for, while `jcr:createdBy` names the engine's service user.
const MY_SUBMISSIONS: PropertyFilter[] = [{ name: "createdBy", value: "@me" }];

// PRETOTYPE: where the current user's submissions stand, by their lifecycle tag, each count choosing the submissions
// it counts in the list under it; waiting on them, the ones the reviewers sent back
const STANDINGS = [
  { tag: "draft", label: "Drafts" },
  { tag: "changes-requested", label: "Waiting on you" },
  { tag: "in-review", label: "In review" },
  { tag: "approved", label: "Approved" },
] as const;

const SUBMISSIONS_HOMEPAGE = "/Submissions";

// PRETOTYPE: the standing chosen is kept in this browser, none kept as null
const isStanding = (value: unknown): value is string | null => value === null
  || STANDINGS.some(one => one.tag === value);

// PRETOTYPE: the dashboard's guided tour, which this widget gives, being the study team's own
const TOUR_STEPS: TourStep[] = [
  { target: "[data-tour='standings']", placement: "bottom-start", title: "Where your studies stand",
    text: "How many of your submissions are drafts, waiting on you, in review or approved. Select one to list only "
      + "those, and again to list them all." },
  { target: "[data-tour='new-submission']", placement: "bottom-end", title: "Start a submission",
    text: "Starts a new submission at once. Upload your study protocol first, and the AI can read it and suggest "
      + "answers for you to confirm." },
  { target: "[data-tour='submissions']", placement: "top", title: "Your submissions",
    text: "Every submission you started, the latest changed first. Select one to open it." },
  { target: "[data-tour='whats-new']", placement: "left-start", title: "What's new",
    text: "What happened lately to your studies, such as a reviewer group approving one or asking for changes. "
      + "Select an item to open its study." },
  { target: "button[aria-label='Notifications']", placement: "bottom-end", title: "Notifications",
    text: "The same news, on every page. The number says how many you haven't read yet." },
  TOUR_AGAIN,
];

// One dashboard widget extension, as the dashboard hands it to the widget it renders.
type WidgetExtension = Record<string, unknown>;

function text(extension: WidgetExtension | undefined, key: string): string | undefined {
  const value = extension?.[key];
  return typeof value === "string" ? value : undefined;
}

interface MySubmissionsWidgetProps {
  extension?: WidgetExtension;
}

// The dashboard widget listing the submissions the current user raised, the most recently modified
// first. It draws its own header, with the action for raising a submission on the title's line. The
// title and subtitle come from the extension, which sets `ext:widgetHideHeader`.
function MySubmissionsWidget({ extension }: MySubmissionsWidgetProps) {
  const [ dialogOpen, setDialogOpen ] = useState(false);
  // Bumped to have the grid read the listing again, after a deletion or a creation it cannot see
  const [ refreshToken, setRefreshToken ] = useState(0);
  const navigate = useNavigate();
  const doFetch = useAuthenticatedFetch();
  const notify = useNotice();
  // With one kind of submission open, a new one is raised at once, there being nothing to choose
  const { choices, loading } = useSchemas();
  const [ creating, setCreating ] = useState(false);
  // Filling the widget's height, the list takes what the header and the standings leave, a page as long as it holds
  const filling = useWidgetFill();
  // The standing chosen, whose submissions alone are listed, and how many each standing counts
  const [ kept, setStanding ] = useStoredSetting<string | null>("iap.dashboard.submissions.standing", null, isStanding);
  const standing = kept ?? undefined;
  const [ counts, setCounts ] = useState<Record<string, number>>({});
  // PRETOTYPE: the tour, shown once the standings are counted, started again from the app bar, or on a phone from
  // beside the action
  const [ counted, setCounted ] = useState(false);
  const tour = useTour("team-dashboard");
  const narrow = useMediaQuery(useTheme().breakpoints.down("md"));
  usePublishedPageContext(useMemo(() => ({ tools: <TourButton onClick={tour.start} /> }), [ tour.start ]));
  useEffect(() => {
    let current = true;
    void Promise.all(STANDINGS.map(one => fetchEntityPage(doFetch, { homepage: SUBMISSIONS_HOMEPAGE, limit: 1,
      filters: [ ...MY_SUBMISSIONS, { name: "tags", value: one.tag } ] }).then(page => [ one.tag, page.totalrows ] as const)))
      .then(read => current && setCounts(Object.fromEntries(read)))
      // Counts that cannot be read are left out, the list still showing every submission
      .catch(() => undefined)
      .finally(() => current && setCounted(true));
    return () => {
      current = false;
    };
  }, [ doFetch, refreshToken ]);
  const filters = useMemo(() => (standing ? [ ...MY_SUBMISSIONS, { name: "tags", value: standing } ] : MY_SUBMISSIONS),
    [ standing ]);

  const extraColumns: EntityGridColumn[] = useMemo(() => [ {
    // PRETOTYPE: what each reviewer group has approved so far, or, consulting, finished reviewing
    field: "__approvals__",
    headerName: "Approvals",
    flex: 1,
    minWidth: 180,
    sortable: false,
    filterable: false,
    cardSlot: "row",
    renderCell: params => (
      <Stack direction="row" sx={{ alignItems: "center", height: "100%" }}>
        <TagChip tags={params.row.tags} category="approval" />
      </Stack>
    ),
    cardValue: row => <TagChip tags={row.tags} category="approval" />,
  }, {
    field: "__actions__",
    headerName: "Actions",
    width: 130,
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
  } ], []);

  // The grid reads the listing again whether or not there is a submission to open
  const created = (path: string) => {
    setDialogOpen(false);
    setRefreshToken(current => current + 1);
    if (path) {
      void navigate(path);
    }
  };

  return (
    <Stack spacing={1} sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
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
        {narrow && <TourButton onClick={tour.start} />}
        <Button data-tour="new-submission" variant="contained" startIcon={<AddIcon />} disabled={creating} onClick={() => {
          if (loading || choices.length !== 1) {
            setDialogOpen(true);
            return;
          }
          setCreating(true);
          createSubmission(doFetch, choices[0].path).then(created)
            .catch((error: unknown) => notify({ title: "The submission was not created", message: messageOf(error) }))
            .finally(() => setCreating(false));
        }}>
          New submission
        </Button>
      </Box>
      {Object.keys(counts).length > 0 && (
        <Box data-tour="standings" role="group" aria-label="Where your submissions stand" sx={{ display: "grid", gap: 1,
          gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: `repeat(${STANDINGS.length}, minmax(0, 1fr))` } }}>
          {STANDINGS.map(one => (
            <StandingTile key={one.tag} label={one.label} count={counts[one.tag] ?? 0} chosen={standing === one.tag}
              onChoose={() => setStanding(standing === one.tag ? null : one.tag)} />
          ))}
        </Box>
      )}
      <Box data-tour="submissions" sx={filling ? { flex: 1, minHeight: 0 } : undefined}>
        <EntityDataGrid
          entityType={SUBMISSION_TYPE}
          filters={filters}
          extraColumns={extraColumns}
          refreshToken={refreshToken}
          emptyMessage="No submissions"
          noResultsMessage="No matching submissions"
          height={filling ? "100%" : undefined}
          autoPageSize={filling}
        />
      </Box>
      { /* Mounted only while open, so that each opening reads the schemas on offer again and starts
           empty */ }
      { dialogOpen && <NewSubmissionDialog onClose={() => setDialogOpen(false)} onCreated={created} /> }
      <GuidedTour steps={TOUR_STEPS} open={tour.open(counted)} onClose={tour.finish} />
    </Stack>
  );
}

// PRETOTYPE: one standing's count, which, chosen, lists only the submissions it counts, and, chosen again, all of them;
// with what in it needs heeding, such as how many are overdue
export function StandingTile({ label, count, chosen, onChoose, detail }: {
  label: string;
  count: number;
  chosen: boolean;
  onChoose: () => void;
  detail?: string;
}) {
  return (
    <ButtonBase aria-pressed={chosen} onClick={onChoose}
      sx={theme => ({ display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "flex-start",
        p: 1.5, borderRadius: 1,
        border: 1, borderColor: chosen ? "primary.main" : "divider", textAlign: "start",
        bgcolor: chosen ? theme.alpha(theme.palette.primary.main, 0.08) : "background.paper",
        "&:hover": { bgcolor: theme.alpha(theme.palette.primary.main, chosen ? 0.12 : 0.04) } })}>
      <Typography variant="h5" component="span" sx={{ fontWeight: "fontWeightBold", lineHeight: 1.2 }}>{count}</Typography>
      <Typography variant="body2" component="span" sx={{ color: chosen ? "primary.main" : "text.secondary" }}>
        {label}
      </Typography>
      {detail && <Typography variant="caption" component="span" sx={{ color: "warning.main" }}>{detail}</Typography>}
    </ButtonBase>
  );
}

export default MySubmissionsWidget;
