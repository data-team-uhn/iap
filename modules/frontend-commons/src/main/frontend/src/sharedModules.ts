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

// The modules this page shares with code built apart from it, such as a derivative project's widgets. That code
// is built with webpack's Module Federation and takes React, emotion and MUI's theming from here, because a copy
// of its own would see none of this page's hooks, theme or styles. The webpack configuration lists what is shared.

// Webpack defines both in a build with Module Federation. Anywhere else, as in a test, neither exists. Initializing
// returns a promise only if a shared module has yet to load, and 1 when every one is already provided.
declare const __webpack_init_sharing__: (scope: string) => Promise<unknown> | number;
declare const __webpack_share_scopes__: Record<string, unknown>;

// The global a federated asset reads the shared modules from, before it loads anything else
export const SHARED_MODULES_GLOBAL = "iapSharedModules";

// The publication, once started, so that it runs once
let publication: Promise<void> | null = null;

async function publish(): Promise<void> {
  await __webpack_init_sharing__("default");
  (globalThis as Record<string, unknown>)[SHARED_MODULES_GLOBAL] = __webpack_share_scopes__.default;
}

// Publishes the shared modules for federated assets to join. Outside a webpack build there are none to publish.
export function publishSharedModules(): Promise<void> {
  publication ??= typeof __webpack_init_sharing__ === "function" ? publish() : Promise.resolve();
  return publication;
}
