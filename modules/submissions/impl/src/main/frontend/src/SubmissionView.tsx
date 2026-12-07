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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Alert, Link, Stack } from "@mui/material";
import { Link as RouterLink, useLocation } from "react-router";

import LoadingOverlay from "@iap/frontend-commons/components/LoadingOverlay";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { describeRequestFailure, readJson, RequestError } from "@iap/frontend-commons/requestFailure";
import { type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { useWorkQueue } from "@iap/frontend-commons/useWorkQueue";
import { sendEvent } from "@iap/frontend-commons/workflowEvents";
import { carriesTag } from "@iap/tags/carriesTag";

import { type AiFinding, aiChecks, aiPreReview } from "./aiFindings";
import { FindingFocusContext } from "./PreSendDialog";
import ReviewScreen from "./review/ReviewScreen";
import SubmissionTasks from "./SubmissionTasks";
import { actionOf } from "./taskModel";
import TeamScreen from "./TeamScreen";

// The extension that once asked for the editor; the page now edits in place
const EDIT = ".edit";
// PRETOTYPE: a reviewer works through a submission on a page of its own
const REVIEW = ".review";

// The system tag on a part of a submission that still lacks something. It is aggregated, so the
// submission carries it while any of its parts does.
const INCOMPLETE_TAG = "incomplete";

const INCOMPLETE_REASON = "Answer everything this request asks for first.";

// Why the submission is not ready for its next step, or nothing when it is
function whyNotReady(submission: SerializedNode | undefined): string | undefined {
  return carriesTag(submission, INCOMPLETE_TAG) ? INCOMPLETE_REASON : undefined;
}

// The page of one submission, as its study team works on it, or, at `<path>.review`, as its reviewers do. The
// submission is read with the `deep` serialization, which also expands the schema version it answers.
function SubmissionView() {
  const location = useLocation();
  const address = location.pathname.replace(/\.html$/, "");
  return address.endsWith(REVIEW) ? <ReviewScreen path={address.slice(0, -REVIEW.length)} /> : <SubmissionPage />;
}

function SubmissionPage() {
  const location = useLocation();
  // The page URL is the submission's repository path, with an optional `.html`. A trailing `.edit`, which once asked
  // for the editor, shows the same page, which edits in place
  const address = location.pathname.replace(/\.html$/, "");
  const path = address.endsWith(EDIT) ? address.slice(0, -EDIT.length) : address;
  const [submission, setSubmission] = useState<SerializedNode>();
  const [error, setError] = useState<string>();
  // The page is loading until the read of the current path settles, one way or the other
  const [loadedPath, setLoadedPath] = useState<string>();
  const loading = loadedPath !== path;
  const fetchUtil = useAuthenticatedFetch();
  // The saves of the submission and the steps that complete it. Each is sent once the ones before it
  // have settled, so a step never overtakes the save of the answer just given.
  const queue = useWorkQueue();
  // The path of the submission on screen; undefined once the page is gone. A step completed after the
  // reader moved on must not bring them back.
  const shownPath = useRef<string | undefined>(path);
  useEffect(() => {
    shownPath.current = path;
    return () => {
      shownPath.current = undefined;
    };
  }, [path]);
  // Bumped when something on the page changes the submission, so that the read below runs again for
  // the same path
  const [reloads, setReloads] = useState(0);
  const readAgain = useCallback(() => setReloads(current => current + 1), []);

  // Reads the submission again, since the saves before the step may change what it still lacks.
  // Rejects with the reason when the submission is not ready for its next step.
  const checkReady = useCallback(() => fetchUtil(`${path}.json`)
    .then(response => {
      if (!response.ok) {
        throw new RequestError(response.status);
      }
      return readJson<SerializedNode>(response);
    })
    .then(fresh => {
      const reason = whyNotReady(fresh);
      if (reason !== undefined) {
        throw new Error(reason);
      }
    }), [ fetchUtil, path ]);

  // Read in both modes. Whether the waiting step can be taken depends on what the request still lacks,
  // which changes while it is filled in.
  useEffect(() => {
    let cancelled = false;
    fetchUtil(`${path}.deep.json`)
      .then(response => {
        if (!response.ok) {
          throw new RequestError(response.status);
        }
        return readJson<SerializedNode>(response);
      })
      .then(json => {
        if (!cancelled) {
          setSubmission(json);
          setError(undefined);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(describeRequestFailure(e));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedPath(path);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [path, fetchUtil, reloads]);

  // PRETOTYPE: before a submission is first sent, the AI's findings, if it read it, come up on sending, for the team to
  // fix, answer or leave each; one they go to fix is shown by the question it is about
  const preReview = useMemo(() => (submission && !submission.identifier ? aiPreReview(submission) : undefined),
    [ submission ]);
  const checks = Boolean(submission && !submission.identifier && aiChecks(submission));
  const [ sending, setSending ] = useState<{ complete: () => void; label: string }>();
  // PRETOTYPE: the AI checks a new submission just before it is sent, its findings beside the page, shown again when
  // the team asks to send or comes back from fixing one
  const [ checking, setChecking ] = useState(false);
  const [ checkOpened, setCheckOpened ] = useState<number>();
  const [ fixing, setFixing ] = useState<string>();
  const fixed = preReview?.findings.find(finding => finding.id === fixing);
  const focus = useMemo(() => fixed && { finding: fixed, question: fixed.subjects.find(one => one.question)?.question,
    onBack: () => setCheckOpened(Date.now()) }, [ fixed ]);
  // The demo's AI takes a moment, as a real one would
  const runCheck = () => {
    setChecking(true);
    setCheckOpened(Date.now());
    void Promise.all([ queue(() => sendEvent(fetchUtil, path, "aiCheck")),
      new Promise(resolve => setTimeout(resolve, 2500)) ])
      .then(readAgain)
      .finally(() => setChecking(false));
  };
  // The part a finding to fix is about opens, its question pointed out
  const [ focusPart, setFocusPart ] = useState<{ part: string; at: number }>();
  const fix = (finding: AiFinding) => {
    setFixing(finding.id);
    const question = finding.subjects.find(one => one.question)?.question;
    if (question) {
      setFocusPart({ part: question.split("/")[0], at: Date.now() });
    }
  };
  const respond = (finding: AiFinding, text: string) => sendEvent(fetchUtil, path, "aiResponse",
    { comment: finding.id, text }).then(readAgain);

  // The steps the request is waiting for, in the app bar, and the AI's findings before it is first sent
  const tasks = (
    <SubmissionTasks
      path={path}
      readinessNote={whyNotReady(submission)}
      queue={queue}
      checkReady={checkReady}
      intercept={checks ? (task, complete) => {
        setSending({ complete, label: actionOf(task) });
        // Checked unless it was, with nothing changed since
        if (!preReview || preReview.findings.some(finding => finding.changed)) {
          runCheck();
        } else {
          setCheckOpened(Date.now());
        }
      } : undefined}
      onCompleted={() => {
        if (shownPath.current === path) {
          readAgain();
        }
      }}
    />
  );

  if (loading && !submission) {
    return <LoadingOverlay open />;
  }
  if (error || !submission) {
    return (
      <Stack spacing={2}>
        <Link component={RouterLink} to="/">← Back to the dashboard</Link>
        <Alert severity="error">{error ?? "This submission cannot be displayed"}</Alert>
      </Stack>
    );
  }
  return (
    <FindingFocusContext value={focus}>
      <TeamScreen path={path} submission={submission} reloads={reloads} queue={queue} onChanged={readAgain}
        tools={tasks} focus={focusPart}
        check={checks ? { review: preReview, checking, canSend: Boolean(sending), sendLabel: sending?.label,
          onFix: fix, onRespond: respond, onCheckAgain: runCheck, opened: checkOpened,
          onSend: () => {
            setFixing(undefined);
            sending?.complete();
          } } : undefined} />
    </FindingFocusContext>
  );
}

export default SubmissionView;
