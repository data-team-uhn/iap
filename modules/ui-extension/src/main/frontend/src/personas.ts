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

import { useSyncExternalStore } from "react";

// A persona, such as "reviewer": a role a user acts in, one at a time. The same account can file its
// own submissions as a submitter and review someone else's as a reviewer. The UI can show each persona
// different extensions.
//
// A persona never grants or withholds access. The server authorizes every request, whatever the
// persona, and hiding a control from a persona must never be the only thing preventing its action.
type Persona = string;

// The personas, least permissive first. The active persona defaults to the first one available.
const PERSONAS: readonly Persona[] = [ "submitter", "reviewer", "navigator", "administrator" ];

// The name the UI shows for each persona
const PERSONA_LABELS: Record<Persona, string> = {
  submitter: "Submitter",
  reviewer: "Reviewer",
  navigator: "Navigator",
  administrator: "Administrator",
};

// The principals, such as groups, that a persona is offered only to the holders of, any one being enough. A navigator
// follows every study submitted, and an administrator runs the instance: jobs the institution gives some people, not
// hats anybody may put on. A persona not named here is offered to everyone.
const PERSONA_PRINCIPALS: Record<Persona, readonly string[]> = {
  navigator: [ "iap-navigators" ],
  // The built-in account belongs to no group
  administrator: [ "iap-administrators", "admin" ],
};

// The personas the deployment has a use for: those named, separated by spaces, by `personas` in
// /libs/iap/conf/Personas, which reaches the page as a `<meta>` tag; all of them if it names none. The least
// permissive one always is, so that everybody has one to act as.
const getDeployedPersonas = (): Persona[] => {
  const named = document.querySelector<HTMLMetaElement>('meta[name="personas"]')?.content.trim().split(/\s+/) ?? [];
  return PERSONAS.filter((persona, index) => index === 0 || named.join("") === "" || named.includes(persona));
};

// The personas the current user may choose between, in the order of PERSONAS: of those the deployment has a use for,
// every one that needs no principal, and those the user holds a principal of. Until the user's principals are known,
// none that needs one. The rest of the module asks this rather than reading PERSONAS, so a rule limiting the choice
// belongs here.
const availablePersonas = (): Persona[] => {
  const held = store().principals ?? [];
  return getDeployedPersonas().filter(persona => !Object.hasOwn(PERSONA_PRINCIPALS, persona)
    || PERSONA_PRINCIPALS[persona].some(principal => held.includes(principal)));
};

// The name the UI shows for a persona, or the persona itself if it has no label. `Object.hasOwn` keeps
// an inherited member, such as `constructor`, from answering for a persona.
const personaLabel = (persona: Persona): string =>
  Object.hasOwn(PERSONA_LABELS, persona) ? PERSONA_LABELS[persona] : persona;

// --- The store -------------------------------------------------------------------------------
//
// The active persona is kept on `window`, not in this module. The control that sets it and the
// components that read it are in different bundles, and each bundle may have its own copy of this
// module. Every copy reads and writes the same object on `window`.
//
// The browser tab's session storage keeps a copy, so that reloading the page keeps the persona. The
// principals are kept with it, or a page reloaded as a navigator would show the submitter's extensions
// until the principals are read again.

// What the store holds: the persona chosen, and the principals the user holds, once known
interface PersonaStore {
  active?: Persona;
  principals?: string[];
}

// The property of `window` that holds the store, also its key in session storage, and the event that announces a
// change. STORE_KEY is exported for code that has to reach the store directly, such as a test resetting it.
const STORE_KEY = "__iapPersona";
const CHANGE_EVENT = "iap:personachange";

const isPersonaStore = (value: unknown): value is PersonaStore => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const { active, principals } = value as Record<string, unknown>;
  return (active === undefined || typeof active === "string")
    && (principals === undefined || (Array.isArray(principals) && principals.every(one => typeof one === "string")));
};

// What the tab kept from before the page was reloaded; empty where it kept nothing readable
const readKeptStore = (): PersonaStore => {
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(STORE_KEY) ?? "{}");
    return isPersonaStore(kept) ? kept : {};
  } catch {
    return {};
  }
};

// The store, created on first use
const store = (): PersonaStore => {
  const holder = window as unknown as Record<string, PersonaStore | undefined>;
  holder[STORE_KEY] ??= readKeptStore();
  return holder[STORE_KEY];
};

// Changes the store, keeps it for a reload, and tells every subscriber
const updateStore = (change: PersonaStore): void => {
  Object.assign(store(), change);
  try {
    window.sessionStorage.setItem(STORE_KEY, JSON.stringify(store()));
  } catch {
    // Storage is not allowed, so a reload goes back to the default
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
};

// Forgets what the tab kept, for signing out: whoever signs in next starts as themselves
const forgetKeptPersona = (): void => {
  try {
    window.sessionStorage.removeItem(STORE_KEY);
  } catch {
    // Storage is not allowed, so nothing was kept
  }
};

// The persona the user is acting as: the one chosen, or the first one available if none was chosen or
// the one chosen is no longer available.
const getActivePersona = (): Persona => {
  const available = availablePersonas();
  const active = store().active;
  return active !== undefined && available.includes(active) ? active : available[0];
};

// Whether a persona was chosen in this tab, rather than the default standing in for one
const isPersonaChosen = (): boolean => store().active !== undefined;

// Makes a persona the active one, and tells every subscriber. A persona that is not available is
// ignored, without an error, since the list a control offers may be out of date.
const setActivePersona = (persona: Persona): void => {
  if (!availablePersonas().includes(persona) || persona === getActivePersona()) {
    return;
  }
  updateStore({ active: persona });
};

// Tells the store which principals, such as groups, the current user holds, which decides the personas they are
// offered, and tells every subscriber
const setHeldPrincipals = (principals: string[]): void => {
  updateStore({ principals: [ ...principals ] });
};

// Calls `onChange` whenever the active persona or the personas available change, until the function returned is called
const subscribeToPersona = (onChange: () => void): (() => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

// The active persona, rendering the component again whenever it changes
const usePersona = (): Persona => useSyncExternalStore(subscribeToPersona, getActivePersona);

// The personas available, as one string that stays the same while they do, so that a snapshot compares equal
const availableKey = (): string => availablePersonas().join(" ");

// The personas available, rendering the component again whenever they change
const useAvailablePersonas = (): Persona[] => {
  const key = useSyncExternalStore(subscribeToPersona, availableKey);
  return key.split(" ");
};

export {
  PERSONAS,
  STORE_KEY,
  availablePersonas,
  forgetKeptPersona,
  getActivePersona,
  isPersonaChosen,
  personaLabel,
  setActivePersona,
  setHeldPrincipals,
  subscribeToPersona,
  useAvailablePersonas,
  usePersona,
  type Persona,
};
