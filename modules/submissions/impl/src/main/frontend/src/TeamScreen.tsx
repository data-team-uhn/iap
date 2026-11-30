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

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import ChevronLeftOutlined from "@mui/icons-material/ChevronLeftOutlined";
import DifferenceOutlined from "@mui/icons-material/DifferenceOutlined";
import ErrorOutlineOutlined from "@mui/icons-material/ErrorOutlineOutlined";
import {
  Box, ButtonBase, IconButton, List, ListItemButton, ListItemText, MenuItem, Paper, Stack, Tab, Tabs, TextField,
  Tooltip, Typography, useMediaQuery, useTheme,
} from "@mui/material";

import PdfViewer from "@iap/documents-pdf-viewer/PdfViewer";
import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import { usePublishedPageContext } from "@iap/frontend-commons/pageContext";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { type SerializedNode, childrenOfType, isNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import type { Enqueue } from "@iap/frontend-commons/useWorkQueue";
import TagChip from "@iap/tags/TagChip";

import { FormItems } from "./FormItems";
import { answersIn, sentBackCopy } from "./review/reviewData";
import { FOLD_SIZE, FOLDED_WIDTH, FoldButton, PANEL_HEIGHT } from "./review/sidePanel";
import SubmissionEditor from "./SubmissionEditor";
import {
  type Requirement,
  type SubmissionForm,
  isApprovalRequirement,
  isDocumentRequirement,
} from "./submissionForm";
import SubmissionProgress from "./SubmissionProgress";
import { changedCounts, firstPart, isIncomplete, partsOf } from "./teamModel";

// The served form, read as a form. A missing list of requirements reads as empty, so that a malformed answer does
// not take the page down.
function asForm(node: Record<string, unknown>): SubmissionForm {
  const requirements = Array.isArray(node.requirements) ? node.requirements as Requirement[] : [];
  return { ...node, requirements } as SubmissionForm;
}

const isPart = (value: unknown): value is string | null => value === null || typeof value === "string";
const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const text = (value: unknown) => (typeof value === "string" ? value : "");

// The newest file of the document attached for a requirement, to show it; none until one is uploaded
function fileFor(submission: SerializedNode, requirement: Requirement): { url: string; title: string } | undefined {
  const document = childrenOfType(submission, "sub/Document").find(one => isNode(one.fulfills)
    && one.fulfills["@path"] === requirement.path);
  const file = document && childrenOfType(document, "sub/DocumentVersion").at(-1)?.file;
  return document && isNode(file) && isNode(file.uploadedFile)
    ? { url: `${text(file["@path"])}/uploadedFile`, title: text(document.title) } : undefined;
}

// A document, filling the rest of the part's height on a wide screen
function DocumentShown({ file }: { file: { url: string; title: string } }) {
  const [ place, setPlace ] = useState<HTMLElement | null>(null);
  return (
    <>
      <Box ref={setPlace} sx={{ height: { xs: "75vh", md: "auto" }, flex: { md: 1 }, minHeight: { xs: 420, md: 0 },
        mt: 2 }} />
      <PdfViewer url={file.url} title={file.title} marks={[]} container={place} plain onClose={() => undefined} />
    </>
  );
}

// PRETOTYPE. A submission as its study team works on it, laid out as its reviewers' screen is: who and what it is in
// the app bar, with its next step; its parts down the side, each saying what it still lacks and what changed since it
// was sent back; the part chosen in the middle, editable while the study is theirs to change; and, once sent, where it
// stands with each reviewer group beside it. A phone shows the submission or its progress, chosen above them.
export default function TeamScreen({ path, submission, reloads, queue, onChanged, tools, focus }: {
  path: string;
  submission: SerializedNode;
  // Bumped when the page reads the submission again, for the form to be read again with it
  reloads: number;
  queue: Enqueue;
  onChanged: () => void;
  // The study's next step, such as sending it, for the app bar
  tools?: ReactNode;
  // A part to open, as the question of an AI finding the team goes to fix
  focus?: { part: string; at: number };
}) {
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("md"));
  const doFetch = useAuthenticatedFetch();
  const { value: form, loadError, reload } = useNode(path, "form", asForm);
  const readFor = useRef(reloads);
  useEffect(() => {
    if (readFor.current !== reloads) {
      readFor.current = reloads;
      void reload();
    }
  }, [ reloads, reload ]);

  usePublishedPageContext({
    title: text(submission.title),
    short: text(submission.identifier) || "Draft",
    details: text(submission.pi),
    badges: <><TagChip tags={submission.tags} category="lifecycle" /><TagChip tags={submission.tags} category="approval" /></>,
    tools,
    workspace: true,
  });

  // The answers as the copy kept when the study was last sent back had them, to say what changed since
  const schema = isNode(submission.schemaVersion) ? text(submission.schemaVersion["@path"]) : "";
  const copy = useMemo(() => sentBackCopy(submission, []), [ submission ]);
  const [ before, setBefore ] = useState<{ path: string; answers: Map<string, string[]> }>();
  useEffect(() => {
    if (!copy) {
      return;
    }
    let cancelled = false;
    doFetch(`${copy.path}/jcr:frozenNode.deep.json`)
      .then(response => (response.ok ? response.json() as Promise<SerializedNode> : undefined))
      .then(node => {
        if (!cancelled && node) {
          setBefore({ path: copy.path, answers: answersIn(node, schema) });
        }
      })
      // A copy that cannot be read only leaves what changed unsaid
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ copy, doFetch, schema ]);
  const changed = useMemo(() => (form && before && before.path === copy?.path
    ? changedCounts(form, answersIn(submission, schema), before.answers) : new Map<string, number>()),
  [ form, before, copy, submission, schema ]);

  const [ stored, setStored ] = useStoredSetting<string | null>(`iap.team.part.${path}`, null, isPart);
  const [ progressOpen, setProgressOpen ] = useStoredSetting("iap.team.progressOpen", true, isFlag);
  const [ tab, setTab ] = useState<"submission" | "progress">("submission");
  // A part asked for from outside opens, as React adjusts state to a prop
  const [ focused, setFocused ] = useState<number>();
  if (focus && focus.at !== focused) {
    setFocused(focus.at);
    setStored(focus.part);
    setTab("submission");
  }

  if (loadError) {
    return <LoadError title="What this request asks for could not be read" message={loadError} onRetry={reload} />;
  }
  if (!form) {
    return <LoadingOverlay open message="Loading the submission" />;
  }
  const editable = form.editable;
  const parts = partsOf(form);
  const chosen = parts.find(part => part.name === stored)?.name ?? firstPart(parts, editable);
  const part = parts.find(one => one.name === chosen);
  const approvals = form.requirements.filter(isApprovalRequirement);
  const sent = Boolean(submission.submittedAt) && approvals.length > 0;

  // What an entry says under its name: what it still lacks, while the team can give it, and what changed
  const marks = (requirement: Requirement) => {
    const count = changed.get(requirement.name);
    const lacking = editable && isIncomplete(requirement);
    return lacking || count ? (
      <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 0.25 }}>
        {lacking && (
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25, color: "warning.main" }}>
            <ErrorOutlineOutlined sx={{ fontSize: "0.9rem" }} />
            {isDocumentRequirement(requirement) ? "Not uploaded yet" : "Still to answer"}
          </Box>
        )}
        {count ? (
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}>
            <DifferenceOutlined sx={{ fontSize: "0.9rem" }} />
            {`${count} changed since sent back`}
          </Box>
        ) : null}
      </Box>
    ) : undefined;
  };

  const contents = narrow ? (
    <TextField select fullWidth size="small" label="Part" value={chosen ?? ""}
      onChange={event => setStored(event.target.value)}>
      {parts.map(one => <MenuItem key={one.name} value={one.name}>{one.label}</MenuItem>)}
    </TextField>
  ) : (
    // Part of the frame, tinted like the app bar, as the reviewers' contents are
    <Paper sx={{ width: 240, flexShrink: 0, py: 0.5, overflowY: "auto", bgcolor: "background.tinted",
      boxShadow: "none" }}>
      <Typography variant="overline" component="h2" sx={{ display: "block", px: 1.5, pt: 0.5, color: "text.secondary" }}>
        Contents
      </Typography>
      <List dense disablePadding aria-label="Parts of the submission">
        {parts.map(one => (
          <ListItemButton key={one.name} selected={one.name === chosen} onClick={() => setStored(one.name)}
            sx={{ alignItems: "flex-start", "&.Mui-selected": { bgcolor: "background.paper" } }}>
            <ListItemText primary={one.label} secondary={marks(one)}
              slotProps={{ secondary: { component: "span", variant: "caption" } }} />
          </ListItemButton>
        ))}
      </List>
    </Paper>
  );

  const file = part && isDocumentRequirement(part) ? fileFor(submission, part) : undefined;
  const container = part && !isDocumentRequirement(part) && isNode(submission.schemaVersion)
    ? childrenOfType(submission.schemaVersion, "sch/FormRequirement").find(one => one["@path"] === part.path)
    : undefined;
  const page = part && (
    <Paper sx={{ flex: 1, minWidth: 0, p: 2, display: "flex", flexDirection: "column", overflowY: { md: "auto" } }}>
      <Typography variant="h5" component="h2">{part.label}</Typography>
      {part.description && <Typography variant="description" sx={{ mb: 2 }}>{part.description}</Typography>}
      {editable
        ? <SubmissionEditor key={part.name} path={path} queueSave={queue} onChanged={onChanged} only={part.name} />
        : container && <FormItems container={container} answers={childrenOfType(submission, "sub/Answer")} level={0} />}
      {file && <DocumentShown key={file.url} file={file} />}
    </Paper>
  );

  const progress = sent && <SubmissionProgress submission={submission} approvals={approvals} compact={!narrow} />;
  const progressPanel = progress && !narrow && (progressOpen ? (
    // The fold button on the panel's edge, outside what scrolls, which would clip it
    <Box sx={{ position: "relative", width: 400, flexShrink: 0, display: "flex" }}>
      <FoldButton side="right" label="Fold the review status away" place={{ left: -FOLD_SIZE / 2 }}
        onClick={() => setProgressOpen(false)} />
      <Paper sx={{ flex: 1, minWidth: 0, p: 2, overflowY: "auto" }}>
        <Typography variant="h6" component="h2" sx={{ mb: 1.5 }}>Review status</Typography>
        {progress}
      </Paper>
    </Box>
  ) : (
    <Paper sx={{ width: FOLDED_WIDTH, py: 1, flexShrink: 0, display: "flex", flexDirection: "column",
      alignItems: "center", gap: 1 }}>
      <Tooltip title="Show the review status" placement="left" disableInteractive>
        <IconButton size="small" aria-label="Show the review status" onClick={() => setProgressOpen(true)}>
          <ChevronLeftOutlined />
        </IconButton>
      </Tooltip>
      <ButtonBase aria-label="Show the review status" onClick={() => setProgressOpen(true)}
        sx={{ writingMode: "vertical-rl", typography: "caption", py: 1, px: 0.5, borderRadius: 1,
          color: "text.secondary" }}>
        Review status
      </ButtonBase>
    </Paper>
  ));

  return (
    // On a wide screen, the workspace fills the window under the app bar, the panels side by side, each scrolling on
    // its own
    <Stack sx={{ gap: 1.5, height: { md: PANEL_HEIGHT } }}>
      {/* The app bar has no room for the next step on a phone, so the page shows it */}
      {narrow && tools && <Box sx={{ display: "flex", justifyContent: "flex-end" }}>{tools}</Box>}
      {narrow && progress && (
        <Tabs value={tab} onChange={(_event, value: "submission" | "progress") => setTab(value)} variant="fullWidth"
          aria-label="What to show">
          <Tab value="submission" label="Submission" />
          <Tab value="progress" label="Review status" />
        </Tabs>
      )}
      {narrow && tab === "progress" && progress
        ? <Paper sx={{ p: 2 }}>{progress}</Paper>
        : (
          <Stack direction={{ xs: "column", md: "row" }}
            sx={{ gap: 1.5, flex: { md: 1 }, minHeight: { md: 0 }, alignItems: "stretch" }}>
            {contents}
            {page}
            {progressPanel}
          </Stack>
        )}
    </Stack>
  );
}
