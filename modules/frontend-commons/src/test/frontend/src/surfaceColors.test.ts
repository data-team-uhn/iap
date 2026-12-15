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

import { getAppBarColor, getPageColor, getSuccessColor, getWarningColor } from "@iap/frontend-commons/surfaceColors";

describe("surface colours", () => {
  afterEach(() => document.head.querySelectorAll("meta").forEach(meta => meta.remove()));

  const configure = (name: string, content: string) => {
    const meta = document.createElement("meta");
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
  };

  it("reads each colour the deployment configures", () => {
    configure("appBarColor", "#192958");
    configure("pageColor", "#f4f5f7");
    configure("warningColor", "#8a5410");
    configure("successColor", "#1d6a3a");

    expect(getAppBarColor()).toBe("#192958");
    expect(getPageColor()).toBe("#f4f5f7");
    expect(getWarningColor()).toBe("#8a5410");
    expect(getSuccessColor()).toBe("#1d6a3a");
  });

  it("gives none where the deployment configures none, or an empty one", () => {
    configure("pageColor", "");

    expect(getAppBarColor()).toBeUndefined();
    expect(getPageColor()).toBeUndefined();
    expect(getWarningColor()).toBeUndefined();
    expect(getSuccessColor()).toBeUndefined();
  });
});
