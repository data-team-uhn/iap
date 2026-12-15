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

// An extension, as the page hands it to the component it renders
export type WidgetExtension = Record<string, unknown>;

// Reads a property holding text; undefined if it is absent or empty
export function getText(extension: WidgetExtension | undefined, key: string): string | undefined {
  const value = extension?.[key];
  return typeof value === "string" && value ? value : undefined;
}

// Reads a multi-valued property, which a node holding a single value serves as a string
export function getTexts(extension: WidgetExtension | undefined, key: string): string[] | undefined {
  const value = extension?.[key];
  if (typeof value === "string") {
    return [ value ];
  }
  return Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : undefined;
}
