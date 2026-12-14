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

import type { AuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { readOutcome, RequestError, UNREADABLE_RESPONSE } from "@iap/frontend-commons/requestFailure";


// Asks the deletion endpoint documented in docs/deletion.md what deleting a resource would do, and
// describes what it answers. The deletion itself is a workflow's `delete` event. The call takes the
// fetch to use as its first argument, and components pass `useAuthenticatedFetch()`.

/** The resources of one node type that block the deletion by referencing the target. */
export interface ReferrerGroup {
  type: string;
  label: string;
  count: number;
  names: string[];
}

/** One guard's objection. */
export interface Veto {
  vetoer: string;
  path: string;
  reason: string;
}

export interface DeletionResponse {
  "status.code": number;
  status: "dryRun";
  /** A sentence for the user; present when there is something to explain. */
  "status.message"?: string;
  /** Whether nothing blocks the deletion. The user's permissions are not part of it. */
  executable?: boolean;
  /** Every subtree the deletion removes, the requested one included. */
  items?: string[];
  removedLinks?: string[];
  referrers?: ReferrerGroup[];
  /** Blocking resources the user cannot read, counted but never named. */
  inaccessibleReferrers?: number;
  vetoes?: Veto[];
}

/**
 * Ask the deletion endpoint what deleting a resource would do.
 *
 * Resolves with the dry run. Rejects with a RequestError for any other answer, holding the endpoint's
 * reason when it gave one. A 404 means there is nothing at that path, and a 400 that it cannot be
 * deleted at all. Rejects as the fetch does when the request gets no answer, or when the user declines
 * to sign back in after their session expired.
 */
export const examineDeletion = async (
  authenticatedFetch: AuthenticatedFetch,
  path: string,
): Promise<DeletionResponse> => {
  const response = await authenticatedFetch(`${path}.deletion.json`);
  const answer = await readOutcome<DeletionResponse>(response);
  if (answer?.status !== "dryRun") {
    throw new RequestError(response.status, answer?.["status.message"] ?? UNREADABLE_RESPONSE);
  }
  return answer;
};
