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

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { Link } from "@mui/material";
import { Link as RouterLink } from "react-router";

import { useAppBarBackRequest } from "@iap/frontend-commons/appBarSlot";
import { ActionIcon } from "@iap/frontend-commons/components/EventAction";
import Logo from "@iap/frontend-commons/components/Logo";
import { getAppBarColor } from "@iap/frontend-commons/surfaceColors";
import { TOUCH_TARGET } from "@iap/frontend-commons/touchTarget";

import { useCrumbs } from "./useCrumbs";

// The application's logo, linking to the landing page, or a back arrow while a page asks for one with useAppBarBack.
// Below `sm`, the logo is its compact mark.
function Branding() {
  const back = useAppBarBackRequest();
  const nearest = useCrumbs().at(-1);
  const onDark = getAppBarColor() !== undefined;

  if (back) {
    return (
      <ActionIcon
        label={back.label ?? (nearest ? `Back to ${nearest.label}` : "Back")}
        icon={<ArrowBackIcon />}
        to={back.to ?? nearest?.path ?? "/"}
        edge="start"
      />
    );
  }
  return (
    <Link
      component={RouterLink}
      to="/"
      underline="none"
      color="inherit"
      sx={{ ...TOUCH_TARGET, display: "flex", alignItems: "center", marginInlineEnd: { md: 2.5 } }}
    >
      <Logo
        variant="compact"
        onDark={onDark}
        sx={{
          display: { xs: "block", sm: "none" },
          blockSize: 32,
          // The full logo, where the deployment has no compact mark
          "&[data-variant='full']": { blockSize: 18 },
        }}
      />
      <Logo onDark={onDark} sx={{ display: { xs: "none", sm: "block" }, blockSize: 32 }} />
    </Link>
  );
}

export default Branding;
