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

import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { describeRequestFailure, readJson, RequestError } from "@iap/frontend-commons/requestFailure";
import type { SerializedNode } from "@iap/frontend-commons/serializedNode";
import { readNode } from "@iap/frontend-commons/useNode";
import { type WorkQueue, useWorkQueue } from "@iap/frontend-commons/useWorkQueue";
import { sendEvent } from "@iap/frontend-commons/workflowEvents";
import { carriesTag } from "@iap/tags/carriesTag";

import { isBeingRead } from "./submissionForm";

// The system tag on a part of a submission that still lacks something. It is aggregated, so the
// submission carries it while any of its parts does.
const INCOMPLETE_TAG = "incomplete";

const INCOMPLETE_REASON = "Answer everything this request asks for first.";

const READING_REASON = "Wait until the document has been read.";

// How often to fetch the submission again while a document is being read, to see when the reading ends
const READING_RECHECK_MILLISECONDS = 3000;

// Whether a document is being read for answers. The next step waits until the reading ends.
function isReading(submission: SerializedNode | undefined): boolean {
  return isBeingRead(submission?.extractionStatus);
}

// Why the submission is not ready for its next step, or nothing when it is
export function whyNotReady(submission: SerializedNode | undefined): string | undefined {
  if (isReading(submission)) {
    return READING_REASON;
  }
  return carriesTag(submission, INCOMPLETE_TAG) ? INCOMPLETE_REASON : undefined;
}

// The extension that asks for the editor rather than the read-only page
const EDIT = ".edit";

// The submission a page is about. The page's address is the submission's repository path, with an optional
// `.html`. A trailing `.edit` asks for the editor, and the server serves the same page for it.
export function parseAddress(pathname: string): { path: string; editing: boolean } {
  const address = pathname.replace(/\.html$/, "");
  const editing = address.endsWith(EDIT);
  return { path: editing ? address.slice(0, -EDIT.length) : address, editing };
}

// Where a submission is edited
export function getEditorAddress(path: string): string {
  return `${path}${EDIT}`;
}

export interface LoadedSubmission {
  submission?: SerializedNode;
  loading: boolean;
  error?: string;
  // Whether a document is being read for answers
  reading: boolean;
  // Whether a job has taken the running reading, for the progress bar
  taken: boolean;
  // Why stopping the reading was refused
  stopFailure?: string;
  // Changes each time the submission is read again, for what else is read with it
  reloads: number;
  // The saves of the submission and the steps that complete it. Each is sent once the ones before it
  // have settled, so a step never overtakes the save of the answer just given.
  queue: WorkQueue;
  readAgain: () => void;
  // Rejects with the reason when the submission is not ready for its next step
  checkReady: () => Promise<void>;
  // Settles once `reading` says whether the documents just sent are being read
  checkReading: () => Promise<void>;
  stopReading: () => void;
  // Whether the page still shows this submission. A step completed after the reader moved on must not
  // bring them back.
  isShown: () => boolean;
}

// The submission a page shows, read with the `deep` serialization, which also expands the schema version
// it answers. It is read again when asked, and once a reading of its documents ends.
export function useSubmission(path: string): LoadedSubmission {
  const [ submission, setSubmission ] = useState<SerializedNode>();
  const [ error, setError ] = useState<string>();
  // Loading until the read of the current path settles, one way or the other
  const [ loadedPath, setLoadedPath ] = useState<string>();
  const doFetch = useAuthenticatedFetch();
  const queue = useWorkQueue();
  // Undefined once the page is gone
  const shownPath = useRef<string | undefined>(path);
  useEffect(() => {
    shownPath.current = path;
    return () => {
      shownPath.current = undefined;
    };
  }, [ path ]);
  const isShown = useCallback(() => shownPath.current === path, [ path ]);
  const [ reloads, setReloads ] = useState(0);
  const readAgain = useCallback(() => setReloads(current => current + 1), []);

  // Reads the submission again, since the saves before the step may change what it still lacks
  const checkReady = useCallback(() => doFetch(`${path}.json`)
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
    }), [ doFetch, path ]);

  useEffect(() => {
    let cancelled = false;
    doFetch(`${path}.deep.json`)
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
  }, [ path, doFetch, reloads ]);

  // The server does not tell the page when a reading ends, so ask until it has. Only the submission's own
  // node is read while waiting, without its references, and the whole submission once, when the reading is
  // over. Each check waits for the one before, so a slow server never gets two at once.
  const reading = isReading(submission);
  const [ taken, setTaken ] = useState(false);
  useEffect(() => {
    if (!reading) {
      return undefined;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const checkLater = () => {
      timer = setTimeout(() => {
        void readNode(doFetch, path, "0")
          .then(node => {
            if (cancelled) {
              return;
            }
            if (isReading(node)) {
              setTaken(typeof node.extractionReadingClaimedBy === "string");
              checkLater();
            } else {
              readAgain();
            }
          })
          // A failed check is tried again later
          .catch(() => {
            if (!cancelled) {
              checkLater();
            }
          });
      }, READING_RECHECK_MILLISECONDS);
    };
    checkLater();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setTaken(false);
    };
  }, [ reading, path, doFetch, readAgain ]);

  // The whole submission takes longer to read, so only whether it is being read is taken from here. A
  // failure is left to the whole read, which follows.
  const checkReading = useCallback(() => readNode(doFetch, path, "0")
    .then(node => {
      if (shownPath.current === path) {
        setSubmission(current => current && { ...current, extractionStatus: node.extractionStatus });
      }
    })
    .catch(() => undefined), [ doFetch, path ]);

  const [ stopFailure, setStopFailure ] = useState<string>();
  const stopReading = useCallback(() => {
    setStopFailure(undefined);
    void sendEvent(doFetch, path, "stopProcessing")
      .then(readAgain, (e: unknown) => setStopFailure(describeRequestFailure(e)));
  }, [ doFetch, path, readAgain ]);

  return {
    submission,
    loading: loadedPath !== path,
    error,
    reading,
    taken,
    stopFailure,
    reloads,
    queue,
    readAgain,
    checkReady,
    checkReading,
    stopReading,
    isShown,
  };
}
