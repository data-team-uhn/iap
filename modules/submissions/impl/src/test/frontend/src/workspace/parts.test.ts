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

import type { Requirement } from "@iap/submissions/submissionForm";
import {
  getParts,
  getPdfPath,
  getSavedStatus,
  getStartingPart,
  getUnanswered,
  getUnconfirmed,
  isIncomplete,
  type Part,
} from "@iap/submissions/workspace/parts";

import { PROTOCOL_PDF, aForm, aProtocol, aQuestion, aSection, aSubmission, withSuggestion } from "./study.fixture";

const TITLE = aQuestion("study/scope/title", "What is the title?");
const LEAD = aQuestion("study/lead", "Who leads it?");

// The only part of a submission asking for the one requirement given
function getOnlyPart(requirement: Requirement): Part {
  const [ part ] = getParts(aSubmission({ requirements: [ requirement ] }));
  if (!part) {
    throw new Error("The submission has no parts");
  }
  return part;
}

describe("the parts of a submission", () => {
  it("are its documents and the sections of its forms, without the approvals", () => {
    expect(getParts(aSubmission()).map(({ name, label, form }) => ({ name, label, form }))).toEqual([
      { name: "protocol", label: "Study protocol", form: undefined },
      { name: "study/scope", label: "Scope", form: "Front door" },
      { name: "study/sites", label: "Sites", form: "Front door" },
    ]);
  });

  it("put the questions in no section first, under the form's own name", () => {
    const form = aForm([ aSection("scope", "", [ TITLE ]), LEAD ]);

    const parts = getParts(aSubmission({ requirements: [ form ] }));

    expect(parts.map(part => part.label)).toEqual([ "Front door", "scope" ]);
    expect(parts[0]?.requirement).toEqual({ ...form, items: [ LEAD ] });
    expect(parts[1]?.requirement).toEqual({ ...form, items: [ TITLE ] });
  });

  it("tell a required question with a suggestion from one with nothing", () => {
    const part = getOnlyPart(aForm([
      TITLE,
      withSuggestion(LEAD, "Dr. Rivera", "Led by Dr. Rivera"),
      aQuestion("study/sponsor", "Who pays?", { value: [ "UHN" ] }),
      aQuestion("study/notes", "Anything else?", { minAnswers: 0 }),
    ]));

    expect(getUnanswered(part).map(question => question.path)).toEqual([ TITLE.path ]);
    expect(getUnconfirmed(part).map(question => question.path)).toEqual([ LEAD.path ]);
    expect(isIncomplete(part)).toBe(true);
  });

  it("are incomplete while a required document is missing", () => {
    const missing = aProtocol([]);

    expect(isIncomplete(getOnlyPart(missing))).toBe(true);
    expect(isIncomplete(getOnlyPart(Object.assign(aProtocol([]), { required: false })))).toBe(false);
    expect(isIncomplete(getOnlyPart(aProtocol()))).toBe(false);
  });
});

describe("the part to open on", () => {
  const parts = getParts(aSubmission());

  it("is the first with something left to do while the submission can be changed", () => {
    expect(getStartingPart(parts, true)?.name).toBe("study/scope");
  });

  it("is the first of all once it cannot be changed, or when nothing is left", () => {
    expect(getStartingPart(parts, false)?.name).toBe("protocol");
    expect(getStartingPart(parts.slice(0, 1), true)?.name).toBe("protocol");
    expect(getStartingPart([], true)).toBeUndefined();
  });
});

describe("getSavedStatus", () => {
  it("says where the saved answer stands against what was read", () => {
    const getStatusOf = (value: string[]) =>
      getSavedStatus(withSuggestion({ ...LEAD, value }, "Dr. Rivera", "Led by"));

    expect(getSavedStatus(LEAD)).toBeUndefined();
    expect(getStatusOf([])).toBe("suggested");
    expect(getStatusOf([ "Dr. Rivera" ])).toBe("accepted");
    expect(getStatusOf([ "Dr. Chen" ])).toBe("changed");
  });
});

describe("getPdfPath", () => {
  const PDF = `${PROTOCOL_PDF.slice(0, PROTOCOL_PDF.lastIndexOf("/"))}/pdfFile`;

  it("is the document itself when it is a PDF", () => {
    expect(getPdfPath({ title: "Protocol.PDF", path: PROTOCOL_PDF }, aSubmission())).toBe(PROTOCOL_PDF);
  });

  it("is the PDF a Word document was converted to, once a passage quotes it", () => {
    const word = { title: "protocol.docx", path: PROTOCOL_PDF };
    const { provenance, ...question } = withSuggestion(LEAD, "Dr. Rivera", "Led by Dr. Rivera");
    const passages = [ { quote: "No place" }, { quote: "Led by Dr. Rivera", source: `${PDF}#page=1` } ];
    const read = aSubmission({
      requirements: [ aForm([ { ...question, provenance: provenance && { ...provenance, passages } } ]) ],
    });

    expect(getPdfPath(word, aSubmission())).toBeUndefined();
    expect(getPdfPath(word, read)).toBe(PDF);
    // A quote from another document says nothing about this one
    expect(getPdfPath({ ...word, path: "/Submissions/demo-1/budget/v1/file/uploadedFile" }, read)).toBeUndefined();
  });

  it("is absent before a file is uploaded", () => {
    expect(getPdfPath({ title: "protocol.pdf" }, aSubmission())).toBeUndefined();
  });
});
