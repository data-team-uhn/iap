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

import { followUpSchemasFor, followUpsOf, isOffered, whyNoneCanStart } from "@iap/schemas/followUpModel";

const FOLLOW_UP = "/LinkTypes/followUp";

const offering = (...links: unknown[]) => ({ "@path": "/Schemas/study", "link:links": links });

const schema = (name: string, title: string, tags: string[], ...versionTags: string[][]) => ({
  "@path": `/Schemas/${name}`,
  title,
  tags,
  ...Object.fromEntries(versionTags.map((own, index) => [
    `v${index + 1}`, { "jcr:primaryType": "sch:SchemaVersion", "@path": `/Schemas/${name}/v${index + 1}`, "tags": own },
  ])),
});

describe("followUpsOf", () => {
  it("lists what each follow-up link names, by name", () => {
    expect(followUpsOf(offering(
      { type: FOLLOW_UP, label: "Renewal", reference: "/Schemas/amendment" },
      { type: "/LinkTypes/related", label: "Other", reference: "/Schemas/other" },
      { type: FOLLOW_UP, label: "Amendment", reference: "/Schemas/amendment" },
    ))).toEqual([
      { kind: "Amendment", schemaPath: "/Schemas/amendment" }, { kind: "Renewal", schemaPath: "/Schemas/amendment" },
    ]);
  });

  it("passes over a link with no name, or whose schema cannot be seen", () => {
    expect(followUpsOf(offering({ type: FOLLOW_UP, reference: "/Schemas/a" }, { type: FOLLOW_UP, label: "Closure" })))
      .toEqual([]);
  });

  it("finds none on a schema without links", () => {
    expect(followUpsOf({ "@path": "/Schemas/study" })).toEqual([]);
  });
});

describe("isOffered", () => {
  it("compares names whatever their case and the space around them", () => {
    const study = offering({ type: FOLLOW_UP, label: "Amendment", reference: "/Schemas/amendment" });

    expect(isOffered(study, " amendment ")).toBe(true);
    expect(isOffered(study, "Renewal")).toBe(false);
  });
});

describe("whyNoneCanStart", () => {
  it("says why no follow-up can be started on a schema", () => {
    expect(whyNoneCanStart(schema("a", "A", [], [ "retired" ], [ "active" ]))).toBeUndefined();
    expect(whyNoneCanStart(schema("a", "A", [], [ "draft" ]))).toMatch(/until it has an active version/);
    expect(whyNoneCanStart(schema("a", "A", [ "retired" ], [ "active" ]))).toMatch(/is retired/);
  });
});

describe("followUpSchemasFor", () => {
  it("leaves out the schema itself and the retired ones", () => {
    const study = schema("study", "Study", []);

    expect(followUpSchemasFor(study, [
      study, schema("renewal", "Renewal", []), schema("old", "Old", [ "retired" ]), schema("amendment", "Amendment", []),
    ]).map(({ title }) => title)).toEqual([ "Amendment", "Renewal" ]);
  });
});
