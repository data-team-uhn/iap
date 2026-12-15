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

import { Box } from "@mui/material";

import WidgetDashboard from "@iap/frontend-commons/components/WidgetDashboard";

// The landing page: a dashboard of the widgets on the `iap/dashboard/widget` extension point, centered on a screen too
// wide for its lists to read well across
function Dashboard() {
  return (
    <Box sx={{ maxWidth: 1360, mx: "auto" }}>
      <WidgetDashboard point="DashboardWidget" />
    </Box>
  );
}

export default Dashboard;
