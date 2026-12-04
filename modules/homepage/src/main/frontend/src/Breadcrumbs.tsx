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

import { Breadcrumbs as MuiBreadcrumbs, Link as MuiLink } from "@mui/material";
import { Link as RouterLink } from "react-router";

import { useAppBarBackRequest } from "@iap/frontend-commons/appBarSlot";
import { useIsWorkspacePage } from "@iap/frontend-commons/workspacePage";

import { useCrumbs } from "./useCrumbs";

// The breadcrumb trail: a link to each of the current URL's crumbs. Nothing is rendered when there is no crumb, or
// while a page asks for the back arrow, which leads to the nearest one. A workspace page gets a denser trail.
function Breadcrumbs() {
  const crumbs = useCrumbs();
  const workspace = useIsWorkspacePage();
  const back = useAppBarBackRequest();

  if (crumbs.length === 0 || back) {
    return null;
  }

  return (
    // The inset is a margin, not a padding, so that the divider under the trail spans only the
    // width of the content
    <MuiBreadcrumbs
      separator="/"
      sx={{
        mx: "var(--iap-content-gutter)",
        pt: workspace ? 0.5 : 2,
        pb: workspace ? 0.5 : 1,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      { crumbs.map(crumb => (
        <MuiLink
          key={crumb.path}
          component={RouterLink}
          to={crumb.path}
          variant="overline"
          underline="hover"
        >
          {crumb.label}
        </MuiLink>
      ))}
    </MuiBreadcrumbs>
  );
}

export default Breadcrumbs;
