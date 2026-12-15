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

import { useEffect, useRef, useState } from "react";

import EditIcon from "@mui/icons-material/Edit";
import StopIcon from "@mui/icons-material/Stop";
import VisibilityIcon from "@mui/icons-material/Visibility";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  Link,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from "@mui/material";
import { Link as RouterLink, Navigate, useLocation, useNavigate } from "react-router";

import LoadError from "@iap/frontend-commons/components/LoadError";
import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import Panel from "@iap/frontend-commons/components/Panel";
import { formatDate } from "@iap/frontend-commons/dates";
import { type SerializedNode, childrenOfType, isNode } from "@iap/frontend-commons/serializedNode";
import { useNode } from "@iap/frontend-commons/useNode";
import TagChip from "@iap/tags/TagChip";

import ApprovalState from "./ApprovalState";
import ReadingBanner from "./ReadingBanner";
import SubmissionEditor from "./SubmissionEditor";
import {
  type DocumentRequirement,
  type Requirement,
  type SubmissionForm,
  describeNothingAttached,
  isApprovalRequirement,
  isDocumentRequirement,
  toFileUrl,
  toTitle,
} from "./submissionForm";
import { schemaLabel } from "./submissionGrid";
import SubmissionReviews from "./SubmissionReviews";
import SubmissionTasks from "./SubmissionTasks";
import { getEditorAddress, parseAddress, useSubmission, whyNotReady } from "./useSubmission";

import type { ReadingPhase } from "./readingProgress";

function formatValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(entry => formatValue(entry)).join(", ");
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  // Anything else, such as a nested node or a missing value, reads as no answer
  return ["string", "number"].includes(typeof value) ? String(value) : "";
}

// Who raised the submission, as the engine recorded it. Content the engine did not create has no
// `createdBy`, and its writer is named instead.
function createdBy(submission: SerializedNode): unknown {
  return submission.createdBy ?? submission["jcr:createdBy"];
}

// What a stored value reads as: the label of the option it picks, when the question offers one.
function labelled(question: SerializedNode, value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(entry => labelled(question, entry));
  }
  const option = childrenOfType(question, "sch/AnswerOption").find(child => child.value === value);
  return option === undefined ? value : option.label ?? option.value;
}

// One question with its answer, or with a placeholder when it is unanswered.
function QuestionRow({ question, answers }: { question: SerializedNode; answers: SerializedNode[] }) {
  const answer = answers.find(candidate =>
    isNode(candidate.question) && candidate.question["@path"] === question["@path"]);
  const value = answer && formatValue(labelled(question, answer.value));
  return (
    <Box>
      <Typography variant="subtitle2">{String(question.text ?? question["@name"])}</Typography>
      {value
        ? <Typography>{value}</Typography>
        : <Typography variant="placeholder">Not answered yet</Typography>}
    </Box>
  );
}

// The items of a form or section: questions, and nested sections with their own headings.
function FormItems(
  { container, answers, level }: { container: SerializedNode; answers: SerializedNode[]; level: number },
) {
  const items = Object.values(container).filter(isNode);
  return (
    <Stack spacing={2}>
      {items.map((item, index) => {
        if (item["sling:resourceType"] === "sch/Question") {
          return <QuestionRow key={"item-" + index} question={item} answers={answers} />;
        }
        if (item["sling:resourceType"] === "sch/Section") {
          return (
            <Box key={"item-" + index}>
              <Typography variant={level === 0 ? "subtitle1" : "subtitle2"} sx={{ fontWeight: "bold", mb: 1 }}>
                {String(item.title ?? item["@name"])}
              </Typography>
              {item.description
                ? <Typography variant="description">{formatValue(item.description)}</Typography>
                : null}
              <FormItems container={item} answers={answers} level={level + 1} />
            </Box>
          );
        }
        return null;
      })}
    </Stack>
  );
}

// The `sub:File` of a document's newest version, which is its last; undefined until a file is
// uploaded. The older versions are not shown.
function currentFile(document: SerializedNode): SerializedNode | undefined {
  const file = childrenOfType(document, "sub/DocumentVersion").at(-1)?.file;
  return isNode(file) && isNode(file.uploadedFile) ? file : undefined;
}

// One attached document: its title, as a link to download its current file. When `named`, it also
// says which requirement it fulfills.
function Attachment({ document, named }: { document: SerializedNode; named: boolean }) {
  const requirement = isNode(document.fulfills) ? document.fulfills : undefined;
  const title = String(document.title ?? document["@name"]);
  const file = currentFile(document);
  // A requirement need not carry a label
  const fulfills = named && typeof requirement?.label === "string" ? requirement.label : undefined;
  return (
    <Box>
      <Typography variant="subtitle2">
        {/* The stored file is always called `uploadedFile`, so the download is named after the title */}
        {file
          ? <Link href={toFileUrl(`${String(file["@path"])}/uploadedFile`)} download={title}>{title}</Link>
          : title}
        {fulfills ? ` — fulfills "${fulfills}"` : ""}
      </Typography>
      {document.description
        ? <Typography variant="description">{formatValue(document.description)}</Typography>
        : null}
    </Box>
  );
}

// The served form, read as a form. A missing list of requirements reads as empty, so that a malformed
// answer does not take the page down.
function asForm(node: Record<string, unknown>): SubmissionForm {
  const requirements = Array.isArray(node.requirements) ? node.requirements as Requirement[] : [];
  return { ...node, requirements } as SubmissionForm;
}

// A requirement's name and what it says about itself, above whatever answers it
function RequirementHeading({ requirement }: { requirement: Requirement }) {
  return (
    <>
      <Typography variant="subtitle1">{toTitle(requirement.label || requirement.name)}</Typography>
      {requirement.description
        ? <Typography variant="description">{requirement.description}</Typography>
        : null}
    </>
  );
}

// The documents the request asks for, and what has been attached for each. Without the form, the
// attached documents are still shown, since they come from the submission itself.
function Documents({ form, loading, documents }: {
  form: SubmissionForm | undefined;
  loading: boolean;
  documents: SerializedNode[];
}) {
  if (loading) {
    return <CircularProgress size={24} aria-label="Loading the documents" />;
  }
  const requirements = (form?.requirements ?? []).filter(isDocumentRequirement);
  const fulfilling = (requirement: DocumentRequirement) => documents.filter(document =>
    isNode(document.fulfills) && document.fulfills["@path"] === requirement.path);
  // A document fulfilling no requirement listed here, such as one that does not apply now, is still
  // shown, after the requirements
  const claimed = new Set(requirements.flatMap(requirement =>
    fulfilling(requirement).map(document => document["@path"])));
  const unattributed = documents.filter(document => !claimed.has(document["@path"]));

  if (requirements.length === 0 && documents.length === 0) {
    return (
      <Typography variant="placeholder">
        {form ? "This request asks for no documents" : "No documents attached"}
      </Typography>
    );
  }

  return (
    <Stack spacing={2} divider={<Divider />}>
      {requirements.map(requirement => {
        const attached = fulfilling(requirement);
        return (
          <Stack key={requirement.name} spacing={1}>
            <RequirementHeading requirement={requirement} />
            {attached.length > 0
              ? attached.map((document, position) =>
                <Attachment key={"attached-" + position} document={document} named={false} />)
              : <Typography variant="placeholder">{describeNothingAttached(requirement)}</Typography>}
          </Stack>
        );
      })}
      {unattributed.map((document, index) =>
        <Attachment key={"other-" + index} document={document} named />)}
    </Stack>
  );
}

// The approvals this request needs, and where each of them stands.
function Approvals({ form }: { form: SubmissionForm | undefined }) {
  if (!form) {
    return <CircularProgress size={24} aria-label="Loading the approvals" />;
  }
  const approvals = form.requirements.filter(isApprovalRequirement);
  if (approvals.length === 0) {
    return <Typography variant="placeholder">This request needs no approvals</Typography>;
  }
  return (
    <Stack spacing={2} divider={<Divider />}>
      {approvals.map(approval => (
        <Stack key={approval.name} spacing={1}>
          <RequirementHeading requirement={approval} />
          <ApprovalState requirement={approval} />
        </Stack>
      ))}
    </Stack>
  );
}

// The documents and approvals a request is asked for. Both come from the form the server serves,
// since a requirement can be conditional and the server resolves the conditions. The form is read
// again whenever `reloads` changes, which is when the page reads the submission again.
function DocumentsAndApprovals({ path, documents, reloads }: {
  path: string;
  documents: SerializedNode[];
  reloads: number;
}) {
  const { value: form, loading, loadError, reload } = useNode(path, "form", asForm);
  const readFor = useRef(reloads);
  useEffect(() => {
    if (readFor.current !== reloads) {
      readFor.current = reloads;
      void reload();
    }
  }, [ reloads, reload ]);

  return (
    <>
      {loadError
        ? <LoadError title="What this request asks for could not be read" message={loadError} onRetry={reload} />
        : null}
      <Panel title="Documents">
        <Documents form={form} loading={loading} documents={documents} />
      </Panel>
      {/* Without the form, nothing is known about the approvals */}
      {loading || form
        ? <Panel title="Approvals"><Approvals form={form} /></Panel>
        : null}
    </>
  );
}

// Whether a reading of the documents was ever asked for, so there is something to say about it
function isReadingAsked(submission: SerializedNode | undefined): boolean {
  return typeof submission?.extractionStatus === "string";
}

// The page of one submission: read-only, or the editor at `<path>.edit`. The read-only page groups
// the answers by the schema's forms and sections, and shows the documents, the approvals and the
// reviews. The submission is read with the `deep` serialization, which also expands the schema
// version it answers.
function SubmissionView() {
  const location = useLocation();
  const navigate = useNavigate();
  const { path, editing } = parseAddress(location.pathname);
  const {
    submission, loading, error, reading, taken, stopFailure, reloads, queue, readAgain, checkReady, checkReading,
    stopReading, isShown,
  } = useSubmission(path);
  // The step the progress bar shows, for the form to say what it waits for
  const [phase, setPhase] = useState<ReadingPhase>();

  // The way back, Stop, the steps the request is waiting for, and the switch between the two modes. It is
  // shown in every state of the page. Loading and failure are where somebody most needs a way out. While a
  // document is read, Stop is the only control left on: the rest waits for the reading to end.
  const headerRow = (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
      <Link component={RouterLink} to="/">← Back to the dashboard</Link>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <Button variant="outlined" color="error" startIcon={<StopIcon />} disabled={!reading} onClick={stopReading}>
          Stop reading
        </Button>
        <SubmissionTasks
          path={path}
          readinessNote={whyNotReady(submission)}
          queue={queue.enqueue}
          checkReady={checkReady}
          blocked={reading}
          onCompleted={() => {
            if (!isShown()) {
              return;
            }
            // Back to the read-only page, read again
            readAgain();
            void navigate(path);
          }}
        />
        <ToggleButtonGroup
          exclusive
          disabled={reading}
          value={editing ? "edit" : "view"}
          // An exclusive group reports null when the selected button is pressed again, and the page
          // then stays as it is
          onChange={(_event, next: string | null) => {
            if (next) {
              // Read again, so that leaving the editor shows what it changed
              readAgain();
              void navigate(next === "edit" ? getEditorAddress(path) : path);
            }
          }}
          aria-label="How to show this submission"
        >
          <ToggleButton value="view">
            <VisibilityIcon fontSize="small" sx={{ mr: 0.5 }} />
            View
          </ToggleButton>
          {/* Offered to every reader. The form the server serves says whether this reader may edit,
              and the editor says so when they may not. */}
          <ToggleButton value="edit">
            <EditIcon fontSize="small" sx={{ mr: 0.5 }} />
            Edit
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>
    </Stack>
  );
  const header = (
    <>
      {headerRow}
      {stopFailure && <Alert severity="error">{stopFailure}</Alert>}
    </>
  );

  const readingBanner = isReadingAsked(submission) && (
    <ReadingBanner path={path} taken={taken} reloads={reloads} onPhase={setPhase} onChanged={readAgain} />
  );

  if (editing) {
    return (
      <Stack spacing={2}>
        {header}
        {readingBanner}
        {/* Keyed by path, so that another submission gets a new editor rather than showing the
            previous one's answers until its form arrives */}
        <SubmissionEditor key={path} path={path} queue={queue} reading={reading} phase={phase}
          onSent={checkReading} onChanged={readAgain} />
      </Stack>
    );
  }
  if (loading) {
    return (
      <Stack spacing={2}>
        {header}
        <LoadingOverlay open />
      </Stack>
    );
  }
  if (error || !submission) {
    return (
      <Stack spacing={2}>
        {header}
        <Alert severity="error">{error ?? "This submission cannot be displayed"}</Alert>
      </Stack>
    );
  }
  // The page's address also matches the folder of all submissions, which the dashboard lists
  if (submission["sling:resourceType"] === "sub/SubmissionsHomepage") {
    return <Navigate to="/" replace />;
  }

  const schemaVersion = isNode(submission.schemaVersion) ? submission.schemaVersion : undefined;
  const answers = childrenOfType(submission, "sub/Answer");
  const documents = childrenOfType(submission, "sub/Document");
  const reviews = childrenOfType(submission, "sub/Review");
  const forms = schemaVersion ? childrenOfType(schemaVersion, "sch/FormRequirement") : [];

  return (
    <Stack spacing={2}>
      {header}
      {readingBanner}
      <Box>
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <Typography variant="h4">{String(submission.title ?? submission["@name"])}</Typography>
          <TagChip tags={submission.tags} category="lifecycle" />
        </Stack>
        <Typography variant="description">
          {schemaLabel(schemaVersion, submission.schema)}
          {submission["jcr:created"]
            ? ` • Created ${formatDate(submission["jcr:created"])} by ${formatValue(createdBy(submission))}`
            : ""}
          {submission["jcr:lastModified"] ? ` • Last modified ${formatDate(submission["jcr:lastModified"])}` : ""}
        </Typography>
      </Box>
      {forms.map((form, index) => (
        <Panel
          key={"form-" + index}
          title={String(form.label ?? form["@name"])}
          subtitle={form.description ? formatValue(form.description) : undefined}
        >
          <FormItems container={form} answers={answers} level={0} />
        </Panel>
      ))}
      <DocumentsAndApprovals path={path} documents={documents} reloads={reloads} />
      <Panel title="Reviews">
        {reviews.length > 0
          ? <SubmissionReviews reviews={reviews} />
          : <Typography variant="placeholder">No reviews yet</Typography>}
      </Panel>
    </Stack>
  );
}

export default SubmissionView;
