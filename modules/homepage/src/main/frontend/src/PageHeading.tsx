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

import { AppBarSlot } from "@iap/frontend-commons/appBarSlot";

// The current page's heading, which the page puts here with AppBarHeading. It gives up its width before
// the bar's other entries do, and takes no room while no page fills it.
function PageHeading() {
  return (
    <AppBarSlot
      name="heading"
      sx={{ display: "flex", flex: "0 1 auto", minInlineSize: 0, ml: 1, "&:empty": { display: "none" } }}
    />
  );
}

export default PageHeading;
