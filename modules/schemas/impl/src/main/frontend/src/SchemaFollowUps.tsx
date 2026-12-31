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

import { useState } from "react";

import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import { Box, Button, Link, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router";

import { EventAction } from "@iap/frontend-commons/components/EventAction";
import LoadError from "@iap/frontend-commons/components/LoadError";
import Panel from "@iap/frontend-commons/components/Panel";
import { lastSegmentOf, pathOf, titleOf, type SerializedNode } from "@iap/frontend-commons/serializedNode";
import { useFocusAfterRemoval } from "@iap/frontend-commons/useFocusAfterRemoval";
import { offers } from "@iap/frontend-commons/workflowEvents";

import AddFollowUpDialog from "./AddFollowUpDialog";
import { followUpsOf, whyNoneCanStart, type FollowUpOffer } from "./followUpModel";
import { schemaPageUrl, useSchemaList } from "./useSchemaList";

interface SchemaFollowUpsProps {
  schema: SerializedNode;
  reload: () => Promise<void>;
}

// One kind of follow-up: its name, the schema it is filed on, and why it cannot be started, if so
function FollowUpRow({ offer, target, schema, reload }: SchemaFollowUpsProps & {
  offer: FollowUpOffer;
  // The schema it is filed on; undefined while the schemas are not read, or if they cannot be
  target?: SerializedNode;
}) {
  const { kind, schemaPath } = offer;
  const obstacle = target && whyNoneCanStart(target);
  return (
    <Stack component="li" direction="row" spacing={1} sx={{ alignItems: "center" }}>
      <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        <Typography>{kind}</Typography>
        <Typography variant="description">
          {"Filed on "}
          <Link component={RouterLink} to={schemaPageUrl(lastSegmentOf(schemaPath))}>
            {target ? titleOf(target) : lastSegmentOf(schemaPath)}
          </Link>
        </Typography>
        { obstacle && <Typography variant="description">{obstacle}</Typography> }
      </Box>
      { offers(schema, "withdrawFollowUp") && (
        <EventAction
          path={pathOf(schema)}
          reload={reload}
          icon={<DeleteOutlinedIcon fontSize="small" />}
          label={`Remove ${kind}`}
          workingLabel="Removing…"
          event="withdrawFollowUp"
          params={{ kind }}
          color="error"
          title={`Remove ${kind} from ${titleOf(schema)}`}
          explanation="No new follow-up of this kind can be started. Those already started are not affected."
          done={`${kind} is removed`}
        />
      ) }
    </Stack>
  );
}

function FollowUpList({ schema, reload }: SchemaFollowUpsProps) {
  const [ adding, setAdding ] = useState(false);
  const { schemas, loading, loadError, reload: reloadSchemas } = useSchemaList();
  const offered = followUpsOf(schema);
  const { list, fallback: addButton, noteRemoval } =
    useFocusAfterRemoval<HTMLUListElement, HTMLButtonElement>(offered.map(({ kind }) => kind));
  return (
    <Panel
      title="Follow-ups"
      subtitle="What a submission can be followed by, whichever version of this schema it is filed on."
      action={offers(schema, "offerFollowUp") && (
        <Button ref={addButton} startIcon={<AddIcon />} disabled={loading || Boolean(loadError)}
          onClick={() => setAdding(true)}>
          Add follow-up
        </Button>
      )}
    >
      { loadError && <LoadError title="The other schemas could not be loaded" message={loadError}
        onRetry={reloadSchemas} sx={{ mb: 2 }} /> }
      { offered.length === 0
        ? <Typography variant="placeholder">This schema has no follow-ups.</Typography>
        : (
          <Stack component="ul" ref={list} spacing={1} sx={{ m: 0, p: 0, listStyle: "none" }}>
            { offered.map(offer => (
              <FollowUpRow key={offer.kind} offer={offer} schema={schema}
                reload={() => {
                  noteRemoval(offer.kind);
                  return reload();
                }}
                target={schemas.find(other => pathOf(other) === offer.schemaPath)} />
            )) }
          </Stack>
        ) }
      { adding && <AddFollowUpDialog schema={schema} schemas={schemas} reload={reload}
        onClose={() => setAdding(false)} /> }
    </Panel>
  );
}

// The kinds of follow-up a schema offers to every submission filed on it, whichever version that is on. Shows nothing
// when there are none and the user may add none.
function SchemaFollowUps(props: SchemaFollowUpsProps) {
  const { schema } = props;
  return followUpsOf(schema).length > 0 || offers(schema, "offerFollowUp") ? <FollowUpList {...props} /> : null;
}

export default SchemaFollowUps;
