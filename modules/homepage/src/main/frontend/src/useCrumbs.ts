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

import { useEffect, useState } from "react";

import { matchPath, useLocation } from "react-router";

import { useAddedCrumbs } from "@iap/frontend-commons/pageCrumbs";
import { getRoutes } from "@iap/frontend-commons/routes";

// An extension on the `iap/coreUI/view` point
type View = Record<string, unknown>;

// The paths of a URL's ancestors, from the top down, without the root and the URL itself:
// "/admin/schemas/study" gives ["/admin", "/admin/schemas"]
const ancestorPaths = (pathname: string): string[] => {
  const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  return segments.slice(0, -1).map((_, index) => "/" + segments.slice(0, index + 1).join("/"));
};

// The current URL's breadcrumbs: each ancestor of the URL that a view's `ext:targetURL` matches, then the crumbs the
// page adds with usePageCrumbs. A crumb is named by the view's `ext:name`, or by the path if it has none. A user is not
// served the views they cannot read, and so gets no crumb for them.
export function useCrumbs(): { path: string; label: string }[] {
  const [ views, setViews ] = useState<View[]>([]);
  const { pathname } = useLocation();
  const added = useAddedCrumbs();

  useEffect(() => {
    getRoutes()
      .then(response => setViews(response as View[]))
      .catch((err: unknown) => console.error("Something went wrong loading the views", err));
  }, []);

  // A target with a parameter, such as `/admin/schemas/:id`, names a crumb for each ancestor it matches.
  //
  // A target with a wildcard, such as `/Submissions/*`, names none. It matches every path under /Submissions.
  // A submission filed in nested folders would otherwise get a "Submission" crumb for each folder above it.
  //
  // A view with `ext:hideCrumb` names none either, such as one the app bar links to already.
  return ancestorPaths(pathname)
    .map(path => {
      const view = views.find(candidate => {
        const target = candidate["ext:targetURL"] as string | undefined;
        return target && candidate["ext:hideCrumb"] !== true && !target.includes("*") && matchPath({ path: target, end: true }, path);
      });
      return view && { path, label: (view["ext:name"] as string | undefined) ?? path };
    })
    .filter(crumb => !!crumb)
    .concat(added);
}
