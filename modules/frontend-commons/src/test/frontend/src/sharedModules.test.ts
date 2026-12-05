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

import { SHARED_MODULES_GLOBAL } from "@iap/frontend-commons/sharedModules";

// The publication is kept in module state, so every test starts from a fresh copy of the module
const freshSharedModules = async () => {
  vi.resetModules();
  return import("@iap/frontend-commons/sharedModules");
};

const published = () => (globalThis as Record<string, unknown>)[SHARED_MODULES_GLOBAL];

describe("publishSharedModules", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(globalThis, SHARED_MODULES_GLOBAL);
  });

  it("publishes nothing outside a webpack build", async () => {
    const { publishSharedModules } = await freshSharedModules();

    await publishSharedModules();

    expect(published()).toBeUndefined();
  });

  it("publishes the default share scope once it is initialized", async () => {
    const scope = { react: {} };
    const initSharing = vi.fn(() => Promise.resolve());
    vi.stubGlobal("__webpack_init_sharing__", initSharing);
    vi.stubGlobal("__webpack_share_scopes__", { default: scope });
    const { publishSharedModules } = await freshSharedModules();

    await publishSharedModules();

    expect(initSharing).toHaveBeenCalledWith("default");
    expect(published()).toBe(scope);
  });

  it("publishes the scope when every shared module is already provided, and initializing returns at once", async () => {
    const scope = { react: {} };
    vi.stubGlobal("__webpack_init_sharing__", vi.fn(() => 1));
    vi.stubGlobal("__webpack_share_scopes__", { default: scope });
    const { publishSharedModules } = await freshSharedModules();

    await publishSharedModules();

    expect(published()).toBe(scope);
  });

  it("initializes the share scope only once", async () => {
    const initSharing = vi.fn(() => Promise.resolve());
    vi.stubGlobal("__webpack_init_sharing__", initSharing);
    vi.stubGlobal("__webpack_share_scopes__", { default: {} });
    const { publishSharedModules } = await freshSharedModules();

    await Promise.all([ publishSharedModules(), publishSharedModules() ]);

    expect(initSharing).toHaveBeenCalledTimes(1);
  });
});
