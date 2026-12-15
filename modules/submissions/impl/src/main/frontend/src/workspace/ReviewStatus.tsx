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

import { Stack, Typography } from "@mui/material";

import type { SerializedNode } from "@iap/frontend-commons/serializedNode";

import ApprovalState from "../ApprovalState";
import { type ApprovalRequirement, toTitle } from "../submissionForm";
import SubmissionReviews from "../SubmissionReviews";

// Where a submission stands with those who decide on it: each approval it needs, and the reviews it got
function ReviewStatus({ approvals, reviews }: { approvals: ApprovalRequirement[]; reviews: SerializedNode[] }) {
  return (
    <Stack sx={{ gap: 2 }}>
      {approvals.map(approval => (
        <Stack key={approval.name} sx={{ gap: 0.25 }}>
          <Typography variant="subtitle2" component="h3">{toTitle(approval.label || approval.name)}</Typography>
          <ApprovalState requirement={approval} />
        </Stack>
      ))}
      {reviews.length > 0 && <SubmissionReviews reviews={reviews} />}
    </Stack>
  );
}

export default ReviewStatus;
