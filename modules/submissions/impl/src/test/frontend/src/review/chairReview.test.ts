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

import { describe, expect, it } from "vitest";

import { chairEmail, chairLink, firstName } from "@iap/submissions/review/chairReview";

describe("chairReview", () => {
  it("links the Chair to the review over the workspace, opened on the letter", () => {
    expect(chairLink("http://localhost:8083", "/Submissions/a/b")).toBe(
      "http://localhost:8083/Submissions/a/b.review?view=review&entry=letter");
  });

  it("calls the coordinator by their first name, and keeps a titled name whole", () => {
    expect(firstName("Sam Okafor")).toBe("Sam");
    expect(firstName("Dr. Elena Varga")).toBe("Dr. Elena Varga");
  });

  it("asks the Chair to check the letter, with the link to it", () => {
    const email = chairEmail({ coordinator: "Sam Okafor", chair: "Dr. Elena Varga", identifier: "IA-00004",
      title: "A study", points: 3, link: "http://x/letter" });

    expect(email).toMatchObject({ to: "Dr. Elena Varga", subject: "IA-00004: a Letter of Review to check",
      sections: [ { heading: "Check the letter", points: [ "http://x/letter" ] } ] });
    expect(email.opening).toBe("Sam Okafor drafted the Letter of Review for IA-00004, A study, with 3 points, and "
      + "asks you to check it before it goes to the study team.");
    expect(email.closing).toContain("comment on it for Sam");
    expect(email.closing).toContain("send the study to the full board");
  });

  it("tells the Chair when the coordinator recommends approval, which only the Chair gives", () => {
    const email = chairEmail({ coordinator: "Sam Okafor", chair: "Dr. Elena Varga", identifier: "IA-00004",
      title: "A study", points: 0, link: "http://x/letter", recommends: "approved" });

    expect(email).toMatchObject({ subject: "IA-00004: recommended for approval",
      opening: "Sam Okafor reviewed IA-00004, A study, and recommends approving it.",
      closing: "You can approve it, send it to the full board, or return it to Sam." });
  });
});
