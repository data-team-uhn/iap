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

import {
  describeSources, sourceFieldsFor, sourcesOf, KEPT_CHOICE, type VersionSources,
} from "@iap/schemas/partSourcesModel";

const AGE = "/Schemas/amendment/v1/form/age";

const link = (version: string, active: boolean, place: string, name: string, carriesOver = true) =>
  ({ version, active, place, name, carriesOver });

const CURRENT = link("2.0", true, "form/age", "Your age");

const OLD_ELSEWHERE = link("1.0", false, "form/years", "Years");

const from = (...links: ReturnType<typeof link>[]) => ({ path: "/Schemas/study", title: "Study", links });

const STUDY = {
  path: "/Schemas/study", title: "Study", version: "/Schemas/study/v2",
  parts: [ { place: "form/age", name: "Your age" }, { place: "form/start", name: "Start" },
    { place: "form/weight", name: "Your weight" } ],
};

const version = (
  { offered = true, choices = [ "form/age", "form/weight" ], sources = [] }: {
    offered?: boolean; choices?: string[]; sources?: ReturnType<typeof from>[];
  } = {},
): VersionSources => ({
  originals: offered ? [ STUDY ] : [],
  parts: [ { path: AGE, choices: offered ? { [STUDY.path]: choices } : {}, sources } ],
});

describe("describeSources", () => {
  it("names the part of the active version, and the schema", () => {
    expect(describeSources(from(CURRENT))).toBe("Starts from “Your age” in Study");
  });

  it("passes over a version where it is in the same place", () => {
    expect(describeSources(from(CURRENT, link("1.0", false, "form/age", "Age")))).toBe("Starts from “Your age” in Study");
  });

  it("names the part of another version where it is elsewhere", () => {
    expect(describeSources(from(CURRENT, OLD_ELSEWHERE)))
      .toBe("Starts from “Your age” in Study, and from “Years” in version 1.0");
  });

  it("names the parts of the other versions when the active one has none", () => {
    expect(describeSources(from(OLD_ELSEWHERE, link("0.9", false, "form/a", "A"))))
      .toBe("Starts from “Years” in version 1.0 and “A” in version 0.9 of Study");
  });
});

describe("describeSources, once the part takes another kind of answer", () => {
  const unfit = link("2.0", true, "form/age", "Your age", false);

  it("says that the two no longer take the same", () => {
    expect(describeSources(from(unfit)))
      .toBe("Starts from “Your age” in Study, but the two no longer take the same kind of answer");
  });

  it("goes by the active version where there is a link into it", () => {
    expect(describeSources(from(CURRENT, link("1.0", false, "form/age", "Age", false))))
      .toBe("Starts from “Your age” in Study");
  });
});

describe("sourcesOf", () => {
  it("finds what a part starts from, and nothing for a part the server does not list", () => {
    const sources = [ from(CURRENT) ];

    expect(sourcesOf(AGE, version({ sources }))).toEqual(sources);
    expect(sourcesOf("/Schemas/amendment/v1/form", version({ sources }))).toEqual([]);
  });
});

describe("sourceFieldsFor", () => {
  const AGE_CHOICE = { value: "/Schemas/study/v2/form/age", label: "Your age (form/age)" };

  const WEIGHT_CHOICE = { value: "/Schemas/study/v2/form/weight", label: "Your weight (form/weight)" };

  it("offers the parts that take the same answer, with nothing set", () => {
    expect(sourceFieldsFor(AGE, version())).toEqual([ {
      original: "/Schemas/study", title: "Study", pickable: true, current: "", choices: [ AGE_CHOICE, WEIGHT_CHOICE ],
    } ]);
  });

  it("starts at the part of the active version it starts from", () => {
    const [ field ] = sourceFieldsFor(AGE, version({ sources: [ from(CURRENT, OLD_ELSEWHERE) ] }));

    expect(field.current).toBe(AGE_CHOICE.value);
    expect(field.choices).toEqual([ AGE_CHOICE, WEIGHT_CHOICE ]);
  });

  it("keeps a choice for what it starts from in older versions only", () => {
    const [ field ] = sourceFieldsFor(AGE, version({ sources: [ from(OLD_ELSEWHERE) ] }));

    expect(field.current).toBe(KEPT_CHOICE);
    expect(field.choices).toEqual([
      AGE_CHOICE, WEIGHT_CHOICE, { value: KEPT_CHOICE, label: "“Years” in version 1.0" },
    ]);
  });

  it("keeps a choice for a part that now takes another answer", () => {
    const [ field ] = sourceFieldsFor(AGE, version({ choices: [ "form/weight" ], sources: [ from(CURRENT) ] }));

    expect(field.choices).toEqual([ WEIGHT_CHOICE, { value: AGE_CHOICE.value, label: "“Your age” in version 2.0" } ]);
  });

  it("only keeps what it starts from in a schema where nothing can be picked", () => {
    expect(sourceFieldsFor(AGE, version({ offered: false, sources: [ from(CURRENT) ] }))).toEqual([ {
      original: "/Schemas/study", title: "Study", pickable: false, current: KEPT_CHOICE,
      choices: [ { value: KEPT_CHOICE, label: "“Your age” in version 2.0" } ],
    } ]);
  });

  it("has nothing to set when nothing takes the same answer, or for a part the server does not list", () => {
    expect(sourceFieldsFor(AGE, version({ choices: [] }))).toEqual([]);
    expect(sourceFieldsFor("/Schemas/amendment/v1/form", version())).toEqual([]);
  });
});
