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

import { render, screen } from "@testing-library/react";

import { FormItems } from "@iap/submissions/FormItems";

const QUESTION = "/Schemas/demo/v1/basics/covered";

// A form with one yes or no question, and its answer as the submission stores it, as text
const form = (dataType: string) => ({
  covered: { "sling:resourceType": "sch/Question", "@path": QUESTION, "@name": "covered", dataType,
    text: "Does consent already obtained cover this use?" },
});
const answered = (value: string[]) => [ { question: { "@path": QUESTION }, value } ];

describe("FormItems", () => {
  it("reads a yes or no answer stored as text as Yes or No", () => {
    const { unmount } = render(<FormItems container={form("boolean")} answers={answered([ "false" ])} level={0} />);
    expect(screen.getByText("No")).toBeInTheDocument();
    unmount();

    render(<FormItems container={form("boolean")} answers={answered([ "true" ])} level={0} />);
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });

  it("leaves the same text as it is for a question that is not yes or no", () => {
    render(<FormItems container={form("text")} answers={answered([ "false" ])} level={0} />);

    expect(screen.getByText("false")).toBeInTheDocument();
  });
});
