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

import { type AuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { sendEvent } from "@iap/frontend-commons/workflowEvents";

// Where submissions live. A `create` event on it raises one.
const SUBMISSIONS_HOMEPAGE = "/Submissions";

// Raises a submission of the schema given, by a `create` event on /Submissions, and answers with its path, or with an
// empty string when the engine created nothing to open. It is untitled until an answer names it.
export async function createSubmission(doFetch: AuthenticatedFetch, schemaVersion: string): Promise<string> {
  return await sendEvent(doFetch, SUBMISSIONS_HOMEPAGE, "create", { schemaVersion }) ?? "";
}
