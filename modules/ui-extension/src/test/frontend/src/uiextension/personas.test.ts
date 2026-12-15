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

import { act, renderHook } from "@testing-library/react";

import {
  PERSONAS,
  STORE_KEY,
  availablePersonas,
  getActivePersona,
  personaLabel,
  setActivePersona,
  setHeldPrincipals,
  subscribeToPersona,
  useAvailablePersonas,
} from "@iap/ui-extension/personas";

// The store is on `window`, so it outlives each test. Deleting it by the exported key returns the next
// test to the default.
afterEach(() => {
  Reflect.deleteProperty(window, STORE_KEY);
  document.head.querySelectorAll("meta[name='personas']").forEach(meta => meta.remove());
});

// Has the deployment name the personas it has a use for
const deploy = (personas: string) => {
  const meta = document.createElement("meta");
  meta.name = "personas";
  meta.content = personas;
  document.head.append(meta);
};

describe("the persona catalogue", () => {
  it("starts with the least permissive persona, which is what the default depends on", () => {
    expect(PERSONAS[0]).toBe("submitter");
    expect(PERSONAS).toContain("reviewer");
    expect(PERSONAS).toContain("administrator");
  });

  it("offers only the personas that need no principal until the principals are known", () => {
    expect(availablePersonas()).toEqual([ "submitter", "reviewer" ]);
  });

  it("offers navigator to the holders of iap-navigators alone", () => {
    setHeldPrincipals([ "everyone", "researchers" ]);
    expect(availablePersonas()).not.toContain("navigator");

    setHeldPrincipals([ "everyone", "iap-navigators" ]);
    expect(availablePersonas()).toEqual([ "submitter", "reviewer", "navigator" ]);
  });

  it.each([ "iap-administrators", "admin" ])("offers administrator to a holder of %s", principal => {
    setHeldPrincipals([ "everyone", principal ]);

    expect(availablePersonas()).toEqual([ "submitter", "reviewer", "administrator" ]);
  });

  it("offers only the personas the deployment has a use for, still to their holders alone", () => {
    deploy("submitter  navigator administrator");
    expect(availablePersonas()).toEqual([ "submitter" ]);

    setHeldPrincipals([ "iap-navigators", "iap-administrators" ]);
    expect(availablePersonas()).toEqual([ "submitter", "navigator", "administrator" ]);
  });

  it("always offers the least permissive persona, and every one when the deployment names none", () => {
    deploy("reviewer");
    expect(availablePersonas()).toEqual([ "submitter", "reviewer" ]);

    document.head.querySelector<HTMLMetaElement>("meta[name='personas']")!.content = " ";
    expect(availablePersonas()).toEqual([ "submitter", "reviewer" ]);
  });

  it("follows the personas available as the principals become known", () => {
    const { result } = renderHook(() => useAvailablePersonas());
    expect(result.current).not.toContain("navigator");

    act(() => setHeldPrincipals([ "iap-navigators" ]));

    expect(result.current).toContain("navigator");
  });

  it("hands out a copy, so a caller cannot corrupt the catalogue", () => {
    const personas = availablePersonas();
    personas.push("intruder");

    expect(availablePersonas()).not.toContain("intruder");
  });

  it("labels the personas for display, falling back to the raw value", () => {
    expect(personaLabel("submitter")).toBe("Submitter");
    expect(personaLabel("reviewer")).toBe("Reviewer");
    expect(personaLabel("navigator")).toBe("Navigator");
    expect(personaLabel("administrator")).toBe("Administrator");
    expect(personaLabel("something-else")).toBe("something-else");
  });
});

describe("the active persona", () => {
  it("defaults to the least permissive persona available", () => {
    expect(getActivePersona()).toBe(availablePersonas()[0]);
  });

  it("changes when a persona is chosen", () => {
    setActivePersona("reviewer");

    expect(getActivePersona()).toBe("reviewer");
  });

  it("refuses a persona that is not on offer, so the constraint holds even from stale callers", () => {
    setActivePersona("reviewer");

    setActivePersona("intruder");

    expect(getActivePersona()).toBe("reviewer");
  });

  it("falls back to the default once the user turns out not to hold the persona chosen", () => {
    setHeldPrincipals([ "iap-navigators" ]);
    setActivePersona("navigator");
    expect(getActivePersona()).toBe("navigator");

    setHeldPrincipals([]);

    expect(getActivePersona()).toBe("submitter");
  });

  it("falls back to the default if the stored persona is no longer available", () => {
    (window as unknown as Record<string, { active: string }>)[STORE_KEY] = { active: "retired-role" };

    expect(getActivePersona()).toBe(availablePersonas()[0]);
  });

  it("notifies subscribers of a change, and stops once unsubscribed", () => {
    let changes = 0;
    const unsubscribe = subscribeToPersona(() => changes++);

    setActivePersona("reviewer");
    expect(changes).toBe(1);

    unsubscribe();
    setActivePersona("submitter");
    expect(changes).toBe(1);
  });

  it("does not notify when the chosen persona is already active", () => {
    setActivePersona("reviewer");
    let changes = 0;
    const unsubscribe = subscribeToPersona(() => changes++);

    setActivePersona("reviewer");

    expect(changes).toBe(0);
    unsubscribe();
  });

  it("is shared with a separately loaded copy of this module", async () => {
    setActivePersona("reviewer");

    // A fresh instance of the module, standing in for another bundle's copy
    vi.resetModules();
    const reloaded = await import("@iap/ui-extension/personas");

    expect(reloaded.getActivePersona()).toBe("reviewer");
  });
});
