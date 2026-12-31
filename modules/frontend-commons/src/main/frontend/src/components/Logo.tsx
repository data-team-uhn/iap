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

import { Box, type SxProps } from '@mui/material';
import { useColorScheme, useTheme, type Theme } from '@mui/material/styles';

// The start of the paths of IAP's own logos, such as "/libs/iap/resources/media/default/logo-light.svg"
const IAP_LOGO = "/libs/iap/resources/media/default/logo-";

interface LogoProps {
  // Which image: the application's logo, by default, or the logo of the institution the
  // deployment belongs to
  source?: "app" | "affiliation";
  // Shows the application's logo as its compact mark on a phone, such as in the app bar
  compactOnPhone?: boolean;
  // The image's size and placement
  sx?: SxProps<Theme>;
}

// A branding image configured under /libs/iap/conf, the one for the current colour scheme.
// The page's `<meta>` tags carry it. The application's logo is `logoLight` or `logoDark`, named by
// `title`. The institution's is `affiliationLogoLight` or `affiliationLogoDark`, named by
// `affiliationName`. Renders nothing if the deployment configures no such image.
//
// The compact mark is `logoCompactLight` or `logoCompactDark`, or IAP's own beside IAP's own full logo. The browser
// fetches only the one that the screen's width calls for. The image's `data-compact` attribute says that there is a
// compact mark, for the caller to size it. Without one, a phone shows the full logo too.
export default function Logo({ source = "app", compactOnPhone = false, sx }: LogoProps) {
  const phone = useTheme().breakpoints.down("sm").replace("@media ", "");
  const { mode, systemMode } = useColorScheme();
  const resolvedMode = (mode === "system" ? systemMode : mode) ?? "light";
  const scheme = resolvedMode === "dark" ? "Dark" : "Light";
  const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;

  const full = meta(`${source === "app" ? "logo" : "affiliationLogo"}${scheme}`);
  const suffix = scheme.toLowerCase();
  const iapMark = full === `${IAP_LOGO}${suffix}.svg` ? `${IAP_LOGO}compact-${suffix}.svg` : undefined;
  const compact = source === "app" && compactOnPhone ? meta(`logoCompact${scheme}`) ?? iapMark : undefined;
  if (!full) {
    return null;
  }
  return (
    <picture style={{ display: "contents" }}>
      { compact && <source media={phone} srcSet={compact} /> }
      <Box
        component="img"
        src={full}
        alt={meta(source === "app" ? "title" : "affiliationName") ?? ""}
        data-compact={compact ? true : undefined}
        sx={sx}
      />
    </picture>
  );
}
