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

import { Alert, AlertTitle, Link, List, ListItem } from "@mui/material";
import { Link as RouterLink } from "react-router";

import { EventButton } from "@iap/frontend-commons/components/EventAction";
import { pathOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { versionLabelOf } from "@iap/frontend-commons/versionNumbers";
import { offers } from "@iap/frontend-commons/workflowEvents";

import { versionPageUrl } from "./useSchemaList";

import type { FollowUpGap } from "./useFollowUpGaps";

interface FollowUpGapsNoticeProps {
  version: SerializedNode;
  gaps: FollowUpGap[];
  // Reads the gaps again
  reload: () => Promise<void>;
}

const hasLinkable = (gap: FollowUpGap) => gap.parts.some(part => part.linkable);

function EmptyParts({ gap: { original, parts } }: { gap: FollowUpGap }) {
  return (
    <List dense disablePadding>
      { parts.map(part => (
        <ListItem key={part.path} disableGutters disablePadding>
          { part.linkable
            ? `${part.name} can be linked to a matching part of version ${original.version}`
            : `${part.name} has no matching part in version ${original.version}` }
        </ListItem>
      )) }
    </List>
  );
}

// Follow-ups of submissions on this version. One action links the parts of them all.
function FollowUpsNotice({ version, gaps, reload }: FollowUpGapsNoticeProps) {
  const label = versionLabelOf(version);
  return (
    <Alert
      severity="info"
      role="note"
      action={gaps.some(hasLinkable) && offers(version, "linkFollowUps") && (
        <EventButton
          path={pathOf(version)}
          reload={reload}
          label="Link matching parts"
          workingLabel="Linking…"
          event="linkFollowUps"
          title={`Link follow-ups to version ${label}`}
          explanation={"Each part of a follow-up that starts from another version of this schema will also start from "
            + `the matching part of version ${label}.`}
          done={`Follow-ups are linked to version ${label}`}
        />
      )}
    >
      { gaps.map(gap => (
        <div key={gap.followUp.path}>
          <AlertTitle>{`Some answers no longer carry over to “${gap.followUp.title}”`}</AlertTitle>
          <EmptyParts gap={gap} />
        </div>
      )) }
    </Alert>
  );
}

// A follow-up filed on this version. Its parts are linked from the page of the version it follows.
function OriginalNotice({ gap }: { gap: FollowUpGap }) {
  const { path, title, version } = gap.original;
  const [ schemaName, versionName ] = path.split("/").slice(-2);
  return (
    <Alert severity="info" role="note">
      <AlertTitle>{`Some answers no longer carry over from “${title}” ${version}`}</AlertTitle>
      <EmptyParts gap={gap} />
      { hasLinkable(gap) && (
        <Link component={RouterLink} to={versionPageUrl(schemaName, versionName)} color="inherit">
          {`Go to version ${version} of “${title}” to link them`}
        </Link>
      ) }
    </Alert>
  );
}

// Lists the parts of a follow-up that start from other versions of a schema, and not from its active one. The version
// shown is that active one, or the follow-up's own. It shows nothing when there is no such part.
function FollowUpGapsNotice({ version, gaps, reload }: FollowUpGapsNoticeProps) {
  const inFollowUps = gaps.filter(gap => gap.original.path === pathOf(version));
  const inThis = gaps.filter(gap => gap.original.path !== pathOf(version));
  return (
    <>
      { inFollowUps.length > 0 && <FollowUpsNotice version={version} gaps={inFollowUps} reload={reload} /> }
      { inThis.map(gap => <OriginalNotice key={gap.original.path} gap={gap} />) }
    </>
  );
}

export default FollowUpGapsNotice;
