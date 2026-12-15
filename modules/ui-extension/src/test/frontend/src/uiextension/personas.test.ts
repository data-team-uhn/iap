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
  forgetKeptPersona,
  getActivePersona,
  personaLabel,
  setActivePersona,
  setHeldPrincipals,
  subscribeToPersona,
  useAvailablePersonas,
} from "@iap/ui-extension/personas";

// What a reload does to the store on `window`; the tab's session storage outlives it
const reload = () => Reflect.deleteProperty(window, STORE_KEY);

// The store is on `window` and in session storage, so it outlives each test. Dropping both returns the
// next test to the default.
afterEach(() => {
  window.sessionStorage.clear();
  reload();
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

describe("the persona over a reload", () => {
  it("keeps the persona chosen, at once for one that needs a principal", () => {
    setHeldPrincipals([ "iap-navigators" ]);
    setActivePersona("navigator");

    reload();

    expect(getActivePersona()).toBe("navigator");
  });

  it("leaves a persona kept that the user turns out not to hold any more", () => {
    setHeldPrincipals([ "iap-navigators" ]);
    setActivePersona("navigator");
    reload();

    setHeldPrincipals([ "everyone" ]);

    expect(getActivePersona()).toBe("submitter");
  });

  it("starts over once the persona kept is forgotten", () => {
    setActivePersona("reviewer");

    forgetKeptPersona();
    reload();

    expect(getActivePersona()).toBe("submitter");
  });

  it.each([ "not json", "null", "[]", '{"active":5}', '{"principals":"admin"}', '{"principals":[1]}' ])(
    "starts in the default when what was kept is %s", kept => {
      window.sessionStorage.setItem(STORE_KEY, kept);

      expect(getActivePersona()).toBe("submitter");
    });

  it("still switches persona where the browser allows no storage", () => {
    const refuse = () => { throw new Error("Storage is not allowed"); };
    vi.stubGlobal("sessionStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });

    setActivePersona("reviewer");
    forgetKeptPersona();

    expect(getActivePersona()).toBe("reviewer");
    vi.unstubAllGlobals();
  });
});
