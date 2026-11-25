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

import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import { Button, Stack, Typography } from "@mui/material";

import { useNotice } from "@iap/frontend-commons/components/NoticeSnackbar";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { messageOf } from "@iap/frontend-commons/requestFailure";
import { useAsyncAction } from "@iap/frontend-commons/useAsyncAction";
import type { Enqueue } from "@iap/frontend-commons/useWorkQueue";
import { offers, sendEvent } from "@iap/frontend-commons/workflowEvents";

import { actionOf, COMPLETE_EVENT, type SubmissionTask } from "./taskModel";
import { useSubmissionTasks } from "./useSubmissionTasks";

export interface TaskCompletion {
  offered: SubmissionTask[];
  working: boolean;
  complete: (task: SubmissionTask) => void;
}

// The tasks a submission is waiting for that the reader can complete with a click, and a way to
// complete one.
//
// Only a task whose `@events` offers the reader `complete` is offered. Another person's task is absent,
// not disabled. A task with outcome options is left out, since a click sends no outcome.
//
// Completing a task is one piece of work on `queue`, the queue that also holds the saves of the
// submission. It starts once the saves before it have settled, and a save asked for meanwhile waits
// for it. It first calls `checkReady`. When that rejects, nothing is completed, and the reader is told
// why.
export function useTaskCompletion(path: string, { queue, checkReady, onCompleted }: {
  queue: Enqueue;
  checkReady?: () => Promise<void>;
  onCompleted?: () => void;
}): TaskCompletion {
  const { tasks, reload } = useSubmissionTasks(path);
  const doFetch = useAuthenticatedFetch();
  const notify = useNotice();
  // Each completion reports its own failure, since only it knows which task's label to name
  const { working, run } = useAsyncAction({ onFailure: () => undefined });

  const checkAndComplete = (task: SubmissionTask) => (checkReady?.() ?? Promise.resolve())
    .then(() => sendEvent(doFetch, task.path, COMPLETE_EVENT));

  const complete = (task: SubmissionTask) => run(() => queue(() => checkAndComplete(task))
    .then(() => {
      onCompleted?.();
      return reload();
    })
    // Says why: the engine's reason when it refused, or else why the step was not sent
    .catch((error: unknown) => notify({ title: `${actionOf(task)} did not go through`, message: messageOf(error) })));

  const offered = tasks.filter(task => offers(task, COMPLETE_EVENT) && task.outcomeOptions.length === 0);
  return { offered, working, complete };
}

// The tasks of `completion`, as buttons saying what completing each does, as its workflow names it, or
// else labelled with the task's label. The page may show them in
// more than one place: each place shares the one completion, so a click on any of them turns all of
// them off. `readinessNote`, when given, says what still stands between the submission and its next
// step.
function SubmissionTasks({ completion: { offered, working, complete }, readinessNote }: {
  completion: TaskCompletion;
  readinessNote?: string;
}) {
  if (offered.length === 0) {
    return null;
  }
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
      { readinessNote && <Typography variant="description">{readinessNote}</Typography> }
      { offered.map(task => (
        <Button
          key={task.path}
          variant="contained"
          startIcon={<SendOutlinedIcon />}
          disabled={working}
          onClick={() => complete(task)}
        >
          {actionOf(task)}
        </Button>
      )) }
    </Stack>
  );
}

export default SubmissionTasks;
