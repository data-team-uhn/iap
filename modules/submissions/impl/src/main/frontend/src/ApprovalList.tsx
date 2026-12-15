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

import { Typography } from "@mui/material";

import { stringsOf } from "@iap/frontend-commons/serializedNode";
import { useTagDefinitions } from "@iap/tags/useTagDefinitions";

// "REB approved" is listed as "REB ✓". Any other outcome, such as "Privacy reviewed", keeps its words.
const shorten = (label: string): string => label.replace(/ approved$/i, " ✓");

// The approvals a submission has, on one line of text, such as "REB ✓ · Digital ✓", with their full labels under the
// pointer. `none` is shown for a submission without any, and nothing while the tag definitions load.
function ApprovalList({ tags, none }: { tags?: unknown; none?: string }) {
  const definitions = useTagDefinitions("approval");
  if (!definitions) {
    return null;
  }
  const names = stringsOf(tags);
  const labels = definitions.filter(definition => names.includes(definition.name))
    .map(definition => definition.label ?? definition.name);
  if (labels.length === 0) {
    return none;
  }
  return (
    <Typography component="span" variant="description" title={labels.join(", ")} sx={{ fontSize: "0.8125rem" }}>
      {labels.map(shorten).join(" · ")}
    </Typography>
  );
}

export default ApprovalList;
