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

const configured = (name: string): string | undefined => {
  const color = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content;
  return color === "" ? undefined : color;
};

// Colours besides the brand's that a deployment can configure in /libs/iap/conf/ThemeColor, which reach the page as
// `<meta>` tags. Each is undefined where the deployment sets none.

// The app bar's own colour, in place of the theme's tinted surface. It is a dark colour, the same in both colour
// schemes, and what is on it uses the dark scheme's colours.
export const getAppBarColor = (): string | undefined => configured("appBarColor");

// The page behind the widgets in the light scheme, in place of the theme's gray
export const getPageColor = (): string | undefined => configured("pageColor");

// What waits on the person and what went well, in the light scheme, in place of the theme's orange and green. The
// dark scheme lightens them.
export const getWarningColor = (): string | undefined => configured("warningColor");
export const getSuccessColor = (): string | undefined => configured("successColor");
