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

# PRETOTYPE. The quick loop for small frontend tweaks against a running instance: builds the frontend once, in
# development mode, without Maven, then pushes only the files that changed since the last push. A tweak takes
# seconds. Unlike push-frontend.sh, it keeps webpack's persistent cache; if a build ever comes out incoherent
# (rebuilt and pushed, the browser still runs old code), wipe the cache or use push-frontend.sh once.
#
# The build lints as it goes, so a lint error stops it, and nothing is pushed.
#
# It also refreshes the `assets` node the page template reads the assets map from, which the content loader
# made out of assets.json: without it, the page keeps loading the previous shell.
#
# After pushing, reload the page. The logs of the last build are kept under aggregated-frontend/target/fastpush.
#
# Usage (from anywhere):
#   ./tools/dev/fastpush.sh
#   URL=http://localhost:8083 ./tools/dev/fastpush.sh     # another instance, default http://localhost:8080
#   USER_PASS=admin:secret ./tools/dev/fastpush.sh         # other credentials, default admin:admin
#
# Build with MUI_LICENSE_KEY set to license the MUI X Pro components.

set -o nounset

REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
URL=${URL:-http://localhost:8080}
USER_PASS=${USER_PASS:-admin:admin}
STATE_DIR="$REPO/aggregated-frontend/target/fastpush"
# What was pushed last, by checksum, kept per instance
STATE="$STATE_DIR/pushed-$(echo "$URL" | md5sum | cut -c1-8).md5"
mkdir -p "$STATE_DIR"

cd "$REPO/aggregated-frontend/src/main/frontend" || exit 1
if [[ ! -x node/node ]]; then
  echo "No node toolchain here: build aggregated-frontend with Maven once first."
  exit 1
fi
rm -rf dist
./node/node node/node_modules/pnpm/bin/pnpm.cjs run aggregate > "$STATE_DIR/aggregate.log" 2>&1 \
  || { tail -5 "$STATE_DIR/aggregate.log"; exit 1; }
./node/node node_modules/webpack/bin/webpack.js --mode=development > "$STATE_DIR/webpack.log" 2>&1 \
  || { grep -m5 -i error "$STATE_DIR/webpack.log"; exit 1; }

cd dist/SLING-INF/content/libs/iap/resources || exit 1
touch "$STATE"
pushed=0
failed=0
for file in *; do
  [[ -f "$file" ]] || continue
  sum=$(md5sum "$file" | cut -d' ' -f1)
  grep -qx "$sum  $file" "$STATE" && continue
  case "$file" in
    *.json | *.map) type=application/json ;;
    *.js) type=application/javascript ;;
    *) type=application/octet-stream ;;
  esac
  status=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -u "$USER_PASS" --form "./$file=@$file;type=$type" \
    "$URL/libs/iap/resources") || status=000
  if [[ "$status" -lt 300 && "$status" != 000 ]]; then
    pushed=$((pushed + 1))
  else
    failed=$((failed + 1))
    echo "FAILED $status $file"
  fi
done
status=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -u "$USER_PASS" -F ":operation=import" -F ":contentType=json" \
  -F ":name=assets" -F ":replace=true" -F ":replaceProperties=true" -F ":content=<assets.json" "$URL/libs/iap/resources")
[[ "$status" -lt 300 ]] || echo "FAILED $status refreshing the assets node"
md5sum -- * > "$STATE" 2>/dev/null
echo "Pushed $pushed changed files to $URL ($failed failures)."
