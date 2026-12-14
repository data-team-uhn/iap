#!/bin/bash

# Copyright 2026 DATA @ UHN. See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

# Fills a running IAP instance with sample data for the submission dashboards: a demo schema
# (with one active version) and a batch of submissions in assorted lifecycle states, some of
# them carrying reviews so the "My review queue" widget has something to show.
#
# This has to run against a live instance rather than ship as Sling-Initial-Content because a
# submission's mandatory `schemaVersion` REFERENCE needs the schema version's UUID, which only
# exists once the schema is stored; the script imports the schema first, reads the UUID back,
# and then generates the submissions. The submissions are created with plain Sling POST
# requests rather than `:operation=import`, because the JSON content importer stores untyped
# values as strings, which Oak rejects for the typed REFERENCE property; the POST servlet's
# `@TypeHint=Reference` handles the conversion properly.
#
# All content is created with the admin user, and each submission records admin in `createdBy`,
# as the engine does for whoever raises one, so every submission shows up in admin's
# "My submissions"; reviews alternate between admin and another (fake) reviewer, so only some
# submissions show up in admin's "My review queue".
#
# Re-running the script is safe: the schema is kept as it is, and every submission is removed
# and recreated, so the same names are reused. Removing one archives it, so each run leaves the
# previous run's submissions in the archive. An approved submission cannot be deleted, so it is
# kept as it is.
#
# Usage (run from the repository root):
#   ./tools/dev/test-data/generate-test-data.sh [options]
#
# Options:
#   -c, --count <n>        How many submissions to create (default: 40).
#   -u, --url <url>        Base URL of the instance (default: $IAP_URL or http://localhost:8080).
#   -p, --password <pw>    Password for the admin user (default: $ADMIN_PASSWORD or admin).
#   -h, --help             Show this help.

set -euo pipefail

URL="${IAP_URL:-http://localhost:8080}"
PASSWORD="${ADMIN_PASSWORD:-admin}"
COUNT=40

usage() {
  # Print the leading comment block (the usage docs above) without the license header.
  sed -n '/^# Fills/,/^$/p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

while [ $# -gt 0 ]; do
  case "$1" in
    -c|--count) COUNT="$2"; shift 2 ;;
    -u|--url) URL="$2"; shift 2 ;;
    -p|--password) PASSWORD="$2"; shift 2 ;;
    -h|--help) usage 0 ;;
    *) echo "Unknown option: $1" >&2; usage 1 ;;
  esac
done

URL="${URL%/}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Imports one node tree; $1 = parent path, $2 = node name, $3 = the JSON content.
import_node() {
  local status
  status="$(curl -s -o /dev/null -w '%{http_code}' -u "admin:$PASSWORD" -X POST \
    -F ":operation=import" \
    -F ":contentType=json" \
    -F ":name=$2" \
    -F ":replace=true" \
    -F ":replaceProperties=true" \
    --form-string ":content=$3" \
    "$URL$1.import")"
  if [ "$status" -lt 200 ] || [ "$status" -ge 300 ]; then
    echo "Failed with HTTP $status while importing $1/$2" >&2
    exit 1
  fi
}

# The schema is only imported if not already present: replacing it would fail anyway once
# submissions reference its version (deleting a referenced node violates referential
# integrity), and skipping keeps the version's UUID stable across re-runs.
if [ "$(curl -s -o /dev/null -w '%{http_code}' -u "admin:$PASSWORD" "$URL/Schemas/DemoStudy.json")" = 200 ]; then
  echo "/Schemas/DemoStudy already exists, keeping it as-is."
else
  echo "Importing the demo schema as /Schemas/DemoStudy ..."
  import_node "/Schemas" "DemoStudy" "$(cat "$SCRIPT_DIR/DemoStudy.json")"
fi

# The jcr:uuid of the node at a path
uuid_of() {
  curl -s -u "admin:$PASSWORD" "$URL$1.json" | python3 -c "import json, sys; print(json.load(sys.stdin)['jcr:uuid'])"
}

VERSION_UUID="$(uuid_of /Schemas/DemoStudy/v1)"
echo "Schema version 1.0 has UUID $VERSION_UUID"
# A submission must name its schema as well as its version: the node type makes both mandatory
SCHEMA_UUID="$(uuid_of /Schemas/DemoStudy)"
PROTOCOL_UUID="$(uuid_of /Schemas/DemoStudy/v1/Protocol)"
APPROVAL_UUID="$(uuid_of /Schemas/DemoStudy/v1/REBApproval)"

# A small sample file attached as the "study protocol" of approved submissions
SAMPLE_FILE="$(mktemp)"
trap 'rm -f "$SAMPLE_FILE"' EXIT
printf 'This is a sample study protocol document, attached by generate-test-data.sh.\n' > "$SAMPLE_FILE"

# Creates one node with the Sling POST servlet; $1 = node path, then the remaining arguments
# are curl -F property assignments. The node must not exist yet, since a plain POST cannot change
# the primary type of an existing node. The submission and its review must be created in separate
# requests: combining them makes the POST servlet auto-create the parent as nt:unstructured before
# the submission's own properties are applied.
post_node() {
  local nodepath="$1"
  shift
  local status
  status="$(curl -s -o /dev/null -w '%{http_code}' -u "admin:$PASSWORD" -X POST "$@" \
    "$URL$nodepath")"
  if [ "$status" -lt 200 ] || [ "$status" -ge 300 ]; then
    echo "Failed with HTTP $status while creating $nodepath" >&2
    exit 1
  fi
}

# Removes the submission at a path through its `delete` event, the one way content is deleted. The
# event is sent only to a submission that exists: posted to a missing path, it would reach the
# default POST servlet, which can create a node there. Fails when the deletion guards keep it.
remove_submission() {
  local nodepath="$1"
  local status
  status="$(curl -s -o /dev/null -w '%{http_code}' -u "admin:$PASSWORD" "$URL$nodepath.json")"
  if [ "$status" = 404 ]; then
    return 0
  fi
  if [ "$status" != 200 ]; then
    echo "Failed with HTTP $status while reading $nodepath" >&2
    exit 1
  fi
  status="$(curl -s -o /dev/null -w '%{http_code}' -u "admin:$PASSWORD" -X POST "$URL$nodepath.delete.json")"
  case "$status" in
    2??) return 0 ;;
    409) return 1 ;;
    *)
      echo "Failed with HTTP $status while removing $nodepath" >&2
      exit 1
      ;;
  esac
}

# Cycles for some variety across the generated submissions. The lifecycle state is a tag (see
# the tag definitions under /Tags), stored in the multivalued `tags` property — hence the
# String[] type hints on the POSTs below, without which a single value imports as a plain string.
STATUSES=(draft submitted in-review changes-requested approved rejected)
TOPICS=("cardiac imaging" "gene therapy" "sleep patterns" "novel biomarkers" "wearable sensors"
  "immunotherapy response" "dietary interventions" "cognitive decline" "post-surgical recovery"
  "antibiotic resistance")
REVIEWERS=(admin jdoe)

echo "Creating $COUNT submissions under /Submissions ..."
for i in $(seq 1 "$COUNT"); do
  STATUS="${STATUSES[$(( i % ${#STATUSES[@]} ))]}"
  TOPIC="${TOPICS[$(( i % ${#TOPICS[@]} ))]}"
  if ! remove_submission "/Submissions/demo-$i"; then
    echo "Keeping /Submissions/demo-$i, which cannot be deleted"
    continue
  fi
  post_node "/Submissions/demo-$i" \
    -F "jcr:primaryType=sub:Submission" \
    -F "createdBy=admin" \
    --form-string "title=Study #$i: ${TOPIC^}" \
    -F "tags=$STATUS" \
    -F "tags@TypeHint=String[]" \
    -F "schemaVersion=$VERSION_UUID" \
    -F "schemaVersion@TypeHint=Reference" \
    -F "schema=$SCHEMA_UUID" \
    -F "schema@TypeHint=Reference"
  # Submissions under review or sent back for changes get an open review whose state mirrors
  # the submission's, alternating between admin (visible in admin's review queue) and another
  # reviewer (not visible); approved ones get a finished review.
  if [ "$STATUS" = "in-review" ] || [ "$STATUS" = "changes-requested" ]; then
    REVIEWER="${REVIEWERS[$(( i % ${#REVIEWERS[@]} ))]}"
    if [ "$STATUS" = "in-review" ]; then REVIEW_STATUS=in-progress; else REVIEW_STATUS="$STATUS"; fi
    post_node "/Submissions/demo-$i/Review1" \
      -F "jcr:primaryType=sub:Review" \
      -F "reviewer=$REVIEWER" \
      -F "requirement=$APPROVAL_UUID" \
      -F "requirement@TypeHint=Reference" \
      -F "tags=$REVIEW_STATUS" \
      -F "tags@TypeHint=String[]"
  elif [ "$STATUS" = "approved" ]; then
    post_node "/Submissions/demo-$i/Review1" \
      -F "jcr:primaryType=sub:Review" \
      -F "reviewer=admin" \
      -F "requirement=$APPROVAL_UUID" \
      -F "requirement@TypeHint=Reference" \
      -F "tags=approved" \
      -F "tags@TypeHint=String[]"
    # Approved submissions also carry a document fulfilling the protocol requirement, with a
    # sample file as its one version (uploaded in a follow-up request: a file parameter would make
    # the creation POST treat all its parameters as node content)
    post_node "/Submissions/demo-$i/Protocol" \
      -F "jcr:primaryType=sub:Document" \
      --form-string "title=protocol.txt" \
      -F "fulfills=$PROTOCOL_UUID" \
      -F "fulfills@TypeHint=Reference"
    post_node "/Submissions/demo-$i/Protocol/v1" -F "jcr:primaryType=sub:DocumentVersion"
    post_node "/Submissions/demo-$i/Protocol/v1/file" -F "jcr:primaryType=sub:File"
    STATUS_CODE="$(curl -s -o /dev/null -w '%{http_code}' -u "admin:$PASSWORD" -X POST \
      -F "uploadedFile=@$SAMPLE_FILE;type=text/plain" "$URL/Submissions/demo-$i/Protocol/v1/file")"
    if [ "$STATUS_CODE" -lt 200 ] || [ "$STATUS_CODE" -ge 300 ]; then
      echo "Failed with HTTP $STATUS_CODE while attaching a file to /Submissions/demo-$i/Protocol" >&2
      exit 1
    fi
  fi
done

echo "Done: /Schemas/DemoStudy plus $COUNT submissions (statuses cycling through: ${STATUSES[*]})."
