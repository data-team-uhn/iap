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

import { type ReactNode, useEffect, useMemo, useState } from "react";

import AssignmentIcon from "@mui/icons-material/AssignmentOutlined";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFileOutlined";
import { Alert, Box, Button, Paper, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useLocation, useNavigate } from "react-router";

import { AppBarHeading, AppBarTools } from "@iap/frontend-commons/appBarSlot";
import AppBarTitle from "@iap/frontend-commons/components/AppBarTitle";
import { GuidedTour, TourButton, useTour } from "@iap/frontend-commons/components/GuidedTour";
import RowSplit from "@iap/frontend-commons/components/RowSplit";
import { formatDate } from "@iap/frontend-commons/dates";
import { type SerializedNode, childrenOfType } from "@iap/frontend-commons/serializedNode";
import { useStoredSetting } from "@iap/frontend-commons/useStoredSetting";
import TagChip from "@iap/tags/TagChip";

import { type AnswerNotes, AnswerNotesContext } from "../AnswerNotes";
import { areDocumentsSent } from "../intake";
import { type ProvenancePassage, parsePdfSource } from "../provenance";
import RequirementBody from "../RequirementBody";
import {
  type FormQuestion,
  type SubmissionForm,
  isApprovalRequirement,
  isDocumentRequirement,
  isFormRequirement,
} from "../submissionForm";
import { submissionTitle } from "../submissionGrid";
import SubmissionTasks from "../SubmissionTasks";
import { type LoadedSubmission, whyNotReady } from "../useSubmission";
import AiNotes from "./AiNotes";
import BeforeSending, { countBeforeSending } from "./BeforeSending";
import { ContentsList, ContentsSelect } from "./Contents";
import DocumentPane from "./DocumentPane";
import {
  ContentsRail,
  FoldedContents,
  FoldedSide,
  PanelTabs,
  type PanelTab,
  ScrollingPanel,
  SidePanel,
  WorkspacePage,
} from "./frame";
import PartNavigation from "./PartNavigation";
import { type Part, getPartQuestions, getParts, getPdfPath, getStartingPart } from "./parts";
import ReviewStatus from "./ReviewStatus";
import { getTourSteps } from "./tour";
import { type DocumentReading, useDocumentReading } from "./useDocumentReading";

import type { LoadedForm } from "../useSubmissionForm";

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const isWidth = (value: unknown): value is number => typeof value === "number" && value > 0;
const isShare = (value: unknown): value is number => typeof value === "number" && value > 0 && value < 1;

// How wide the panel beside the page starts, and how narrow it and the page may be made
const SIDE_WIDTH = 400;
const SIDE_LEAST = 280;
const PAGE_LEAST = 376;

const SUBMISSION_TAB = "submission";
const NOTES_TAB = "notes";
const CHECKLIST_TAB = "checklist";
const REVIEW_TAB = "review";

// The PDF of the document a part asks for, once one is uploaded
function getPartDocument(part: Part, form: SubmissionForm): { url: string; title: string } | undefined {
  const document = isDocumentRequirement(part.requirement) ? part.requirement.attached.at(-1) : undefined;
  const url = document && getPdfPath(document, form);
  return document && url ? { url, title: document.title } : undefined;
}

// The first passage of a question that is in the document given
function getPassageIn(question: FormQuestion, url: string): ProvenancePassage | undefined {
  return question.provenance?.passages
    .find(({ source }) => source !== undefined && parsePdfSource(source).url === url);
}

// The part whose name the page's address ends with. A malformed one names none.
function parsePartName(hash: string): string | undefined {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return undefined;
  }
}

// What the submission is called and where it stands, in the app bar
function WorkspaceHeading({ submission, onTour }: { submission: SerializedNode; onTour: () => void }) {
  const created = submission["jcr:created"];
  const modified = submission["jcr:lastModified"];
  return (
    <>
      <AppBarHeading>
        <AppBarTitle
          title={submissionTitle(submission)}
          status={<TagChip tags={submission.tags} category="lifecycle" />}
          details={[
            ...created ? [ { label: "Created", value: `Created ${formatDate(created)}` } ] : [],
            ...modified ? [ { label: "Last modified", value: `Last modified ${formatDate(modified)}` } ] : [],
          ]}
        />
      </AppBarHeading>
      <AppBarTools><TourButton onClick={onTour} /></AppBarTools>
    </>
  );
}

// What went wrong with the reading, and another try where one can help
function ReadingProblem({ reading }: { reading: DocumentReading }) {
  return reading.problem && (
    <Alert
      severity={reading.problem.severity}
      action={reading.problem.canRetry
        ? <Button size="small" color="inherit" onClick={reading.retry}>Try again</Button>
        : undefined}
    >
      {reading.problem.message}
    </Alert>
  );
}

// A part's title after what it is. A section is named after its form, quieter.
function PartTitle({ part }: { part: Part }) {
  const Icon = isFormRequirement(part.requirement) ? AssignmentIcon : InsertDriveFileIcon;
  return (
    <Box data-tour="page-title" sx={{ alignSelf: "flex-start", px: 2, pt: 1.5, pb: 1 }}>
      <Typography variant="h6" component="h2">
        <Icon aria-hidden sx={{ fontSize: "1.15rem", verticalAlign: "-0.1em", mr: 1, color: "text.secondary" }} />
        {part.form ?? part.label}
        {part.form !== undefined && (
          <>
            {" "}
            <Box component="span" sx={{ color: "text.secondary", fontWeight: "fontWeightRegular" }}>
              {`› ${part.label}`}
            </Box>
          </>
        )}
      </Typography>
      {part.description && <Typography variant="description">{part.description}</Typography>}
    </Box>
  );
}

// Lays out a loaded submission: the list of its parts, the part shown over the way to the next, and the panel
// beside them. A phone shows one of these at a time, chosen above them.
function Workspace({ path, submission, form, page, fields }: {
  path: string;
  submission: SerializedNode;
  form: SubmissionForm;
  page: LoadedSubmission;
  fields: LoadedForm;
}) {
  const narrow = useMediaQuery(useTheme().breakpoints.down("md"), { noSsr: true });
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { editable } = form;
  const tour = useTour(editable ? "submission-draft" : "submission-sent");
  const reading = useDocumentReading({
    path,
    form,
    reading: page.reading,
    awaitingReading: fields.awaitingReading,
    taken: page.taken,
    checkReading: page.checkReading,
    onChanged: fields.readFormAgain,
    onStop: page.stopReading,
  });

  const parts = useMemo(() => getParts(form), [ form ]);
  // The part shown is kept in the address, so that a reload or a link comes back to it
  const asked = parsePartName(hash);
  const documentPart = parts.find(part => isDocumentRequirement(part.requirement));
  const [ starting ] = useState(() => (reading.offer ? documentPart : getStartingPart(parts, editable))?.name);
  const named = parts.find(part => part.name === asked) ?? parts.find(part => part.name === starting) ?? parts.at(0);
  // The other parts wait while the documents are read, so the page goes back to the document
  const current = (reading.running ? documentPart : undefined) ?? named;

  const [ left, setLeft ] = useState<ReadonlySet<string>>(new Set());
  const [ selected, setSelected ] = useState<string>();
  // The passage open in its document
  const [ passage, setPassage ] = useState<ProvenancePassage>();
  // The question to bring into view, once its part is on screen
  const [ pointed, setPointed ] = useState<{ question: string }>();
  const [ tab, setTab ] = useState(SUBMISSION_TAB);
  const [ sideTab, setSideTab ] = useState<string>();
  const [ sideOpen, setSideOpen ] = useStoredSetting("iap.submissionWorkspace.sideOpen", true, isFlag);
  const [ contentsOpen, setContentsOpen ] = useStoredSetting("iap.submissionWorkspace.contentsOpen", true, isFlag);
  const [ sideWidth, setSideWidth ] = useStoredSetting("iap.submissionWorkspace.sideWidth", SIDE_WIDTH, isWidth);
  // The share of the height the form keeps over a document it quotes
  const [ splitAt, setSplitAt ] = useStoredSetting("iap.submissionWorkspace.splitAt", 0.5, isShare);
  const [ scroller, setScroller ] = useState<HTMLElement | null>(null);
  const [ workArea, setWorkArea ] = useState<HTMLElement | null>(null);
  const [ pageColumn, setPageColumn ] = useState<HTMLElement | null>(null);

  const currentName = current?.name;
  useEffect(() => {
    if (pointed) {
      scroller?.querySelector(`[data-question="${CSS.escape(pointed.question)}"]`)?.scrollIntoView({ block: "center" });
    }
  }, [ pointed, scroller, currentName ]);

  const notes = useMemo<AnswerNotes>(() => ({ selected, onSelect: setSelected }), [ selected, setSelected ]);

  if (!current) {
    return <Typography variant="placeholder">This request asks nothing yet.</Typography>;
  }

  const go = (part: Part) => {
    setTab(SUBMISSION_TAB);
    if (part === current) {
      return;
    }
    setLeft(before => new Set([ ...before, current.name ]));
    setPassage(undefined);
    scroller?.scrollTo({ top: 0 });
    void navigate({ hash: encodeURIComponent(part.name) }, { replace: true });
  };
  const showQuestion = (question: FormQuestion) => {
    const part = parts.find(each => getPartQuestions(each).some(other => other.path === question.path));
    if (part) {
      go(part);
      setSelected(question.path);
      setPointed({ question: question.path });
    }
  };

  const document = getPartDocument(current, form);
  const inForm = isFormRequirement(current.requirement);
  // Beside a form, the notes on its questions. Beside a document, the notes on everything read from it.
  const noted = inForm
    ? getPartQuestions(current).filter(question => question.provenance !== undefined)
    : parts.flatMap(getPartQuestions).filter(question => document && getPassageIn(question, document.url));
  const selectNote = (question: FormQuestion) => {
    setSelected(question.path);
    if (inForm) {
      setPointed({ question: question.path });
    } else if (document) {
      setPassage(getPassageIn(question, document.url));
    }
  };

  const approvals = form.requirements.filter(isApprovalRequirement);
  const reviews = childrenOfType(submission, "sub/Review");
  const decided = (!editable && approvals.length > 0) || reviews.length > 0;
  const tabs: PanelTab[] = [
    { value: NOTES_TAB, label: "AI notes", count: reading.running ? 0 : noted.length },
    ...editable ? [ { value: CHECKLIST_TAB, label: "Before you send", count: countBeforeSending(parts) || undefined } ] : [],
    ...decided ? [ { value: REVIEW_TAB, label: "Review status" } ] : [],
  ];
  const beside = tabs.find(each => each.value === sideTab)?.value ?? (!editable && decided ? REVIEW_TAB : NOTES_TAB);
  const panels: Record<string, ReactNode> = {
    [NOTES_TAB]: (
      <AiNotes
        parts={parts}
        questions={noted}
        reading={reading}
        selected={selected}
        besideQuestion={inForm && !narrow}
        disabled={!editable}
        onSelect={narrow ? showQuestion : selectNote}
        onShowQuestion={showQuestion}
        onShowPassage={(question, shown) => {
          setPassage(shown);
          setSelected(question.path);
          // The document takes room from the form, so the question is brought back into view
          setPointed({ question: question.path });
        }}
        onRejectEvidence={fields.rejectEvidence}
      />
    ),
    [CHECKLIST_TAB]: <BeforeSending parts={parts} onGo={go} onShowQuestion={showQuestion} />,
    [REVIEW_TAB]: <ReviewStatus approvals={approvals} reviews={reviews} />,
  };

  // The document a note quotes, when it is not the part shown: under the form, or over the page on a phone
  const quoted = passage?.source !== undefined && (inForm || narrow)
    ? (
      <DocumentPane
        url={parsePdfSource(passage.source).url}
        title={passage.cite ?? "Your document"}
        passage={passage}
        inDialog={narrow}
        onClose={() => setPassage(undefined)}
      />
    )
    : undefined;

  const contents = { parts, current, running: reading.running, onGo: go };
  const part = (
    <>
      <PartTitle part={current} />
      <Stack
        ref={setScroller}
        sx={{
          gap: 2, px: 2, pb: 2, pt: 1, flex: quoted && !narrow ? `${splitAt} 1 0` : "1 1 0", minHeight: { md: 0 },
          overflowY: { md: "auto" },
        }}
      >
        {!editable && (
          <Alert severity="info">You can read this submission, but not change it.</Alert>
        )}
        {!inForm && <ReadingProblem reading={reading} />}
        <AnswerNotesContext value={notes}>
          <RequirementBody
            key={current.name}
            path={path}
            requirement={current.requirement}
            disabled={!editable || reading.running
              || (!inForm && form.readsDocuments === true && areDocumentsSent(form))}
            states={fields.states}
            onAnswered={fields.saveField}
            onRejectEvidence={fields.rejectEvidence}
            queueSave={page.queue.enqueue}
            onChanged={fields.readFormAgain}
          />
        </AnswerNotesContext>
        {document && (
          <DocumentPane url={document.url} title={document.title} passage={narrow ? undefined : passage} />
        )}
      </Stack>
      {quoted && !narrow && (
        <>
          <RowSplit at={splitAt} onAt={setSplitAt} container={() => pageColumn} label="Resize the form and the document" />
          <Box
            sx={{
              flex: `${1 - splitAt} 1 0`, minHeight: 0, display: "flex", flexDirection: "column", px: 2, pb: 1.5,
              overflow: "hidden",
            }}
          >
            {quoted}
          </Box>
        </>
      )}
      <PartNavigation
        parts={parts}
        current={current}
        reading={reading}
        offersReading={isDocumentRequirement(current.requirement)
          || (isFormRequirement(current.requirement) && current.requirement.confirmsCategory === true)}
        narrow={narrow}
        onGo={go}
        stepNote={editable ? whyNotReady(submission) : undefined}
        step={(
          <SubmissionTasks
            path={path}
            queue={page.queue.enqueue}
            checkReady={page.checkReady}
            onCompleted={() => {
              if (page.isShown()) {
                fields.readFormAgain();
              }
            }}
          />
        )}
      />
    </>
  );

  return (
    <>
      <WorkspaceHeading submission={submission} onTour={tour.start} />
      <GuidedTour steps={getTourSteps(editable, narrow)} open={tour.open(!reading.running)} onClose={tour.finish} />
      {narrow
        ? (
          <Stack sx={{ gap: 1.5 }}>
            {page.stopFailure && <Alert severity="error">{page.stopFailure}</Alert>}
            <Box data-tour="side-tabs">
              <PanelTabs
                label="What to show"
                tabs={[ { value: SUBMISSION_TAB, label: "Submission" }, ...tabs ]}
                value={tab}
                onChange={setTab}
                narrow
              />
            </Box>
            {tab === SUBMISSION_TAB
              ? (
                <>
                  <ContentsRail narrow>
                    <Box sx={{ px: 1.5, pb: 1 }}><ContentsSelect {...contents} /></Box>
                  </ContentsRail>
                  <Paper sx={{ display: "flex", flexDirection: "column" }}>{part}</Paper>
                </>
              )
              : <Paper sx={{ p: 1.5 }}>{panels[tab]}</Paper>}
            {quoted}
          </Stack>
        )
        : (
          <Stack sx={{ gap: 1.5, height: "100%", minHeight: 0 }}>
            {page.stopFailure && <Alert severity="error">{page.stopFailure}</Alert>}
            <Stack direction="row" sx={{ gap: 1.5, flex: 1, minHeight: 0 }}>
              {contentsOpen
                ? (
                  <ContentsRail narrow={false} onFold={() => setContentsOpen(false)}>
                    <ScrollingPanel follow={current.name} noScrollbar>
                      <ContentsList {...contents} left={left} editable={editable} read={reading.finished} />
                    </ScrollingPanel>
                  </ContentsRail>
                )
                : <FoldedContents onOpen={() => setContentsOpen(true)} />}
              <WorkspacePage joined={contentsOpen}>
                <Box ref={setWorkArea} sx={{ display: "flex", height: "100%", minHeight: 0 }}>
                  <Box
                    ref={setPageColumn}
                    sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}
                  >
                    {part}
                  </Box>
                  {sideOpen && (
                    <SidePanel
                      label="Beside the submission"
                      tabs={tabs}
                      value={beside}
                      onChange={setSideTab}
                      width={sideWidth}
                      onWidth={setSideWidth}
                      container={() => workArea}
                      least={SIDE_LEAST}
                      pageLeast={PAGE_LEAST}
                      onReset={() => setSideWidth(SIDE_WIDTH)}
                      onFold={() => setSideOpen(false)}
                    >
                      <ScrollingPanel follow={selected}>
                        <Box sx={{ p: 1.5 }}>{panels[beside]}</Box>
                      </ScrollingPanel>
                    </SidePanel>
                  )}
                </Box>
              </WorkspacePage>
              {!sideOpen && (
                <FoldedSide
                  tabs={tabs}
                  value={beside}
                  onOpen={next => {
                    setSideTab(next);
                    setSideOpen(true);
                  }}
                />
              )}
            </Stack>
          </Stack>
        )}
    </>
  );
}

export default Workspace;
