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

const stubScreen = (matches: (query: string) => boolean) => vi.stubGlobal("matchMedia", (query: string) => ({
  matches: matches(query), media: query, onchange: null,
  addEventListener: () => undefined, removeEventListener: () => undefined,
  addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
}));

// Makes the screen as narrow as a phone's, or not, for components that ask through matchMedia
export function stubPhone(phone = true) {
  stubScreen(query => phone && query.includes("max-width"));
}

// Makes the screen wider than every breakpoint, for components that ask through matchMedia
export function stubWideScreen() {
  stubScreen(query => query.includes("min-width"));
}
