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

// Tells the rest of the page that the user raised or deleted a submission, so that what counts them counts again. An
// event on `window`, since each widget is a bundle of its own.
const CHANGE_EVENT = "iap:submissionschange";

export function announceSubmissionsChange(): void {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

// Calls `onChange` whenever the user raises or deletes a submission, until the function returned is called
export function subscribeToSubmissionsChange(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}
