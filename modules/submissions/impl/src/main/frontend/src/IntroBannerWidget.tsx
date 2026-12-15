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

import CloseIcon from "@mui/icons-material/Close";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, Button, IconButton, Link, Typography } from "@mui/material";

import { startTour } from "@iap/frontend-commons/components/GuidedTour";
import { useWidgetHidden } from "@iap/frontend-commons/components/Widget";
import { fetchEntityPage } from "@iap/frontend-commons/entityGrid/pagination";
import { useAuthenticatedFetch } from "@iap/frontend-commons/reLogin";
import { useProfilePreference } from "@iap/user-profiles/useProfilePreference";

import { subscribeToSubmissionsChange } from "./submissionsChange";
import { getText, type WidgetExtension } from "./widgetExtension";

// The value of the preference that says the introduction was hidden
export const HIDDEN = "hidden";

interface IntroBannerWidgetProps {
  extension?: WidgetExtension;
}

// A line on the dashboard saying what the application is for, with a way to read more and to take the dashboard's
// guided tour. The extension gives:
// - `ext:text`, the line itself;
// - `ext:readMoreURL`, the page to read more on, with no link without it;
// - `ext:tour`, the tour to take, `dashboard` if absent;
// - `ext:preference`, the profile preference that remembers the line was hidden, `dashboardIntro` if absent, so that
//   it stays hidden on every browser. Without a definition of that preference, it is hidden for the page alone.
// It shows only to somebody who has started a submission, since the dashboard greets anybody else with a way to
// start one, and its place in the dashboard goes with it while it does not show.
function IntroBannerWidget({ extension }: IntroBannerWidgetProps) {
  const doFetch = useAuthenticatedFetch();
  const [ preference, setPreference ] = useProfilePreference(getText(extension, "ext:preference") ?? "dashboardIntro");
  // Whether the person has started a submission, undefined until it is known
  const [ started, setStarted ] = useState<boolean>();

  useEffect(() => {
    // Only the latest count is kept
    let latest = 0;
    const count = () => {
      const asked = ++latest;
      // Submissions that cannot be counted are taken for none, the dashboard greeting the person as new
      void fetchEntityPage(doFetch, { homepage: "/Submissions", limit: 1,
        filters: [{ name: "createdBy", value: "@me" }] })
        .then(page => page.totalrows > 0, () => false)
        .then(found => asked === latest && setStarted(found));
    };
    count();
    const unsubscribe = subscribeToSubmissionsChange(count);
    return () => {
      latest = -1;
      unsubscribe();
    };
  }, [ doFetch ]);

  const shown = Boolean(started) && preference !== undefined && preference !== HIDDEN;
  useWidgetHidden(!shown);
  if (!shown) {
    return null;
  }

  const readMore = getText(extension, "ext:readMoreURL");
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2.5, rowGap: 1.5 }}>
      <InfoOutlinedIcon color="primary" aria-hidden />
      <Typography variant="body2" sx={{ flex: "1 1 30rem", color: "text.secondary" }}>
        {getText(extension, "ext:text")}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        { readMore && (
          <Link href={readMore} variant="body2" sx={{ fontWeight: "fontWeightMedium", px: 1 }}>Read more</Link>
        ) }
        <Button variant="outlined" size="small" onClick={() => startTour(getText(extension, "ext:tour") ?? "dashboard")}>
          Take the tour
        </Button>
        {/* Hidden at once; a save that does not take hides it for this page alone */}
        <IconButton aria-label="Hide this introduction" size="small" onClick={() => void setPreference(HIDDEN)}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
    </Box>
  );
}

export default IntroBannerWidget;
