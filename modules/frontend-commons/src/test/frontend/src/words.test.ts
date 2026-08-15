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

import { capitalize, countOf, initialsOf, listed, nounFor } from "@iap/frontend-commons/words";

describe("capitalize", () => {
  it("puts the first letter in upper case, and leaves the rest and an empty word alone", () => {
    expect(capitalize("passage of text")).toBe("Passage of text");
    expect(capitalize("")).toBe("");
  });
});

describe("initialsOf", () => {
  it("takes the first letters of the first and last words, in upper case", () => {
    expect(initialsOf("jane q. doe")).toBe("JD");
    expect(initialsOf("  Jane  ")).toBe("J");
  });

  it("gives nothing for a blank name", () => {
    expect(initialsOf("   ")).toBe("");
  });
});

describe("listed", () => {
  it("joins the last word with \"and\" and the others with commas", () => {
    expect(listed([ "added", "removed", "moved" ])).toBe("added, removed and moved");
    expect(listed([ "added", "moved" ])).toBe("added and moved");
  });

  it("gives a single word as it is, and nothing for none", () => {
    expect(listed([ "added" ])).toBe("added");
    expect(listed([])).toBe("");
  });
});

describe("countOf", () => {
  it("puts the noun in the singular for one, and in the plural otherwise", () => {
    expect(countOf(1, "field")).toBe("1 field");
    expect(countOf(3, "field")).toBe("3 fields");
    expect(countOf(0, "field")).toBe("0 fields");
  });
});

describe("nounFor", () => {
  it("gives the noun alone, in the singular for one and the plural otherwise", () => {
    expect(nounFor(1, "field")).toBe("field");
    expect(nounFor(2, "field")).toBe("fields");
  });
});
