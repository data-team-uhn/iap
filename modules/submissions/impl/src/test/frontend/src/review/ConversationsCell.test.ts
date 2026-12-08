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

import { standingOf } from "@iap/submissions/review/ConversationsCell";

const message = (side: string, author: string, at: string, extra: Record<string, unknown> = {}) => ({
  "jcr:primaryType": "sub:Message", side, author, text: `${author} wrote`, "jcr:created": at, ...extra });

describe("standingOf", () => {
  it("counts what waits on the reader and what they have not read, and finds the latest word", () => {
    const conversations = {
      team: { "jcr:primaryType": "sub:Lane", audience: "team",
        answered: { "jcr:primaryType": "sub:Thread", reads: { "reb-reviewer": "2026-11-03T00:00:00Z" },
          a: message("reviewers", "reb-reviewer", "2026-11-01T10:00:00Z"),
          b: message("team", "researcher", "2026-11-04T10:00:00Z") },
        held: { "jcr:primaryType": "sub:Thread",
          a: message("reviewers", "reb-reviewer", "2026-11-01T10:00:00Z"),
          b: message("team", "researcher", "2026-11-05T10:00:00Z", { held: true }) } },
      reviewers: { "jcr:primaryType": "sub:Lane", audience: "reviewers",
        chat: { "jcr:primaryType": "sub:Thread", reads: { "reb-reviewer": "2026-11-09T00:00:00Z" },
          a: message("reviewers", "digital-reviewer", "2026-11-02T10:00:00Z") } },
    };

    // The team's answer not sent yet neither waits on the reviewer nor counts as unread
    expect(standingOf(conversations, "reb-reviewer")).toEqual({ waiting: 1, unread: 1,
      latest: { author: "researcher", text: "researcher wrote" } });
  });
});
