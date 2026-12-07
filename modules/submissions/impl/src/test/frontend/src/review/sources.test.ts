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

import type { ReviewData, ReviewNote } from "@iap/submissions/review/reviewData";
import { withSources } from "@iap/submissions/review/sources";
import { QUESTION, type FormQuestion } from "@iap/submissions/submissionForm";


const question = (value: string[]): FormQuestion => ({ name: "dept", type: QUESTION, path: "about/dept",
  text: "Which department?", dataType: "text", minAnswers: 1, maxAnswers: 1, options: [], value });
const reading = (fields: Partial<ReviewNote>) => ({ id: "n", kind: "evidence", question: "about/dept",
  extracted: "Anesthesia", ...fields }) as ReviewNote;
const linked = (asked: FormQuestion, note: ReviewNote) =>
  withSources({ notes: [ note ] } as unknown as ReviewData, [ asked ]).notes.length === 1;

describe("withSources", () => {
  it("links an answer in words kept close to what the AI read", () => {
    expect(linked(question([ "Anaesthesia" ]), reading({ distance: 10 }))).toBe(true);
    expect(linked(question([ "Surgery" ]), reading({ distance: 80 }))).toBe(false);
  });

  it("links an answer no reading measured when it is what the AI read, as one taken from its suggestion", () => {
    expect(linked(question([ "Anesthesia" ]), reading({}))).toBe(true);
    expect(linked(question([ "Anesthesia and surgery" ]), reading({}))).toBe(false);
  });
});
