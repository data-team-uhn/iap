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
  childrenOf, childrenOfPrimaryType, childrenOfType, descriptionOf, isNode, isTagged, lastSegmentOf, nameOf,
  namesInPath, pathOf, stringsOf, tagsOf, textOf, textValuesOf, titleOf, unescapedName, versionNameFromRoute,
} from "@iap/frontend-commons/serializedNode";

describe("isNode", () => {
  it("tells a node from a value or a list of values", () => {
    expect(isNode({ "jcr:primaryType": "nt:unstructured" })).toBe(true);
    expect([ null, "text", 3, [ {} ] ].some(isNode)).toBe(false);
  });
});

describe("childrenOf", () => {
  const node = { "title": "Scale", "2": { "@name": "2" }, "10": { "@name": "10" }, "low": { "@name": "low" },
    "values": [ { "@name": "listed" } ] };

  it("lists the children in the order the node keeps them", () => {
    expect(childrenOf({ ...node, "@order": [ "low", "10", "2" ] }).map(child => child["@name"]))
      .toEqual([ "low", "10", "2" ]);
  });

  it("leaves out a name the serialization gives no node for", () => {
    expect(childrenOf({ ...node, "@order": [ "gone", "2" ] }).map(child => child["@name"])).toEqual([ "2" ]);
  });

  it("lists them as their keys come when the node says no order", () => {
    // Whole numbers first, whatever order they were written in
    expect(childrenOf(node).map(child => child["@name"])).toEqual([ "2", "10", "low" ]);
  });
});

describe("childrenOfType", () => {
  it("keeps the children of one resource type, in the node's order", () => {
    const node = { "@order": [ "b", "a", "c" ],
      "a": { "@name": "a", "sling:resourceType": "x/Task" },
      "b": { "@name": "b", "sling:resourceType": "x/Task" },
      "c": { "@name": "c", "sling:resourceType": "x/Token" } };

    expect(childrenOfType(node, "x/Task").map(child => child["@name"])).toEqual([ "b", "a" ]);
  });
});

describe("childrenOfPrimaryType", () => {
  it("keeps the children of one primary type, in the node's order", () => {
    const node = { "@order": [ "b", "a", "c" ], "jcr:primaryType": "sch:Schema",
      "a": { "@name": "a", "jcr:primaryType": "sch:SchemaVersion" },
      "b": { "@name": "b", "jcr:primaryType": "sch:SchemaVersion" },
      "c": { "@name": "c", "jcr:primaryType": "nt:unstructured" } };

    expect(childrenOfPrimaryType(node, "sch:SchemaVersion").map(child => child["@name"])).toEqual([ "b", "a" ]);
  });
});

describe("stringsOf", () => {
  it("reads a list, a bare single value, and nothing else", () => {
    expect(stringsOf([ "a", 3, "b" ])).toEqual([ "a", "b" ]);
    expect(stringsOf("a")).toEqual([ "a" ]);
    expect(stringsOf(undefined)).toEqual([]);
    expect(stringsOf(3)).toEqual([]);
  });
});

describe("isTagged", () => {
  it("finds a tag its own tags list, whether they hold several or one", () => {
    expect(isTagged({ tags: [ "draft", "active" ] }, "active")).toBe(true);
    expect(isTagged({ tags: "active" }, "active")).toBe(true);
  });

  it("finds no tag the node does not carry itself", () => {
    expect(isTagged({ tags: [ "draft" ] }, "active")).toBe(false);
    expect(isTagged({ inheritedTags: [ "active" ] }, "active")).toBe(false);
    expect(isTagged({}, "active")).toBe(false);
  });
});

describe("textValuesOf", () => {
  it("reads strings and numbers as text, from a list or a bare single value", () => {
    expect(textValuesOf([ "a", 1, null, { b: 2 } ])).toEqual([ "a", "1" ]);
    expect(textValuesOf(3)).toEqual([ "3" ]);
    expect(textValuesOf(undefined)).toEqual([]);
  });
});

describe("textOf", () => {
  it("reads a string property that says something, and nothing else", () => {
    const node = { title: "Consent", blank: "  ", count: 3 };

    expect(textOf(node, "title")).toBe("Consent");
    expect([ "blank", "count", "missing" ].map(key => textOf(node, key))).toEqual([ undefined, undefined, undefined ]);
  });
});

describe("lastSegmentOf", () => {
  it("gives the name a path ends with", () => {
    expect(lastSegmentOf("/Submissions/ab/request")).toBe("request");
    expect(lastSegmentOf("request")).toBe("request");
  });
});

describe("unescapedName", () => {
  it("undoes the escapes JCR puts in a name, and leaves the rest as it is", () => {
    expect(unescapedName("jcr%3Atitle")).toBe("jcr:title");
    expect(unescapedName("application%2Fpdf")).toBe("application/pdf");
    expect(unescapedName("100%25")).toBe("100%");
    expect(unescapedName("plain")).toBe("plain");
  });
});

describe("what a node says about itself", () => {
  const study = { "@path": "/Schemas/study", "@name": "study", "title": "Clinical study", "description": "Current",
    "tags": [ "active", 3 ] };

  it("reads its path, name, title, description and own tags", () => {
    expect(pathOf(study)).toBe("/Schemas/study");
    expect(nameOf(study)).toBe("study");
    expect(titleOf(study)).toBe("Clinical study");
    expect(descriptionOf(study)).toBe("Current");
    expect(tagsOf(study)).toEqual([ "active" ]);
  });

  it("names a node without a title by its name, and says nothing it does not hold", () => {
    const bare = { "@name": "bare", "title": " " };
    expect(titleOf(bare)).toBe("bare");
    expect(descriptionOf(bare)).toBeUndefined();
    expect(tagsOf(bare)).toEqual([]);
  });
});

describe("namesInPath", () => {
  it("reads the names below a homepage, decoded", () => {
    expect(namesInPath("/Catalogues/my%20registry/v2")).toEqual([ "my registry", "v2" ]);
    expect(namesInPath("/Catalogues")).toEqual([]);
  });

  it("reads an administration page's path below its tool the same way", () => {
    expect(namesInPath("/admin/catalogues/registry/v2/")).toEqual([ "registry", "v2" ]);
    expect(namesInPath("/admin/catalogues")).toEqual([]);
  });

  it("reads a node by its path", () => {
    expect(namesInPath({ "@path": "/Schemas/study/v2" })).toEqual([ "study", "v2" ]);
  });

  it("finds the version a path leads to, if any", () => {
    expect(versionNameFromRoute("/admin/schemas/study/v2")).toBe("v2");
    expect(versionNameFromRoute("/Schemas/study/v2")).toBe("v2");
    expect(versionNameFromRoute("/admin/schemas/study")).toBeUndefined();
  });
});
