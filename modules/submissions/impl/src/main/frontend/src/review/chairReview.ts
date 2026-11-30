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

// PRETOTYPE. The REB Chair's review of a coordinator's Letter of Review: who the Chair is, how a letter waiting on
// them is told apart, and the email that asks them to check it.

import type { IssuesEmail } from "./notifyEmail";

// The group whose members review the REB's letters, and, for the email's greeting, the one Chair the demo has
export const CHAIR_GROUP = "reb-chairs";
export const CHAIR_USER = "reb-chair";
// The tag on a review, and its submission, while its letter waits on the Chair
export const WITH_CHAIR = "chair-review";

// Where the Chair checks a letter: the review over the whole workspace, opened on the letter
export const LETTER_PARAM = "entry";
export const LETTER_ENTRY = "letter";
export function chairLink(origin: string, path: string): string {
  return `${origin}${path}.review?view=review&${LETTER_PARAM}=${LETTER_ENTRY}`;
}

// "Sam" for "Sam Okafor"; a title and a family name stay whole, as "Dr. Elena Varga"
export function firstName(name: string): string {
  return /^(Dr|Prof)\.?\s/.test(name) ? name : name.split(/\s+/)[0] ?? name;
}

// PRETOTYPE: the coordinator recommends changes, with their Letter of Review, or approval; the Chair alone decides
export function chairEmail({ coordinator, chair, identifier, title, points, link, recommends = "changes-requested" }: {
  coordinator: string;
  chair: string;
  identifier: string;
  title: string;
  points: number;
  link: string;
  recommends?: "changes-requested" | "approved";
}): IssuesEmail {
  const approval = recommends === "approved";
  return {
    from: "Research review notifications",
    to: chair,
    subject: approval ? `${identifier}: recommended for approval` : `${identifier}: a Letter of Review to check`,
    opening: approval
      ? `${coordinator} reviewed ${identifier}, ${title}, and recommends approving it.`
      : `${coordinator} drafted the Letter of Review for ${identifier}, ${title}, with `
        + `${points === 1 ? "1 point" : `${points} points`}, and asks you to check it before it goes to the study team.`,
    sections: [ { heading: approval ? "Check the review" : "Check the letter", points: [ link ] } ],
    closing: approval
      ? `You can approve it, send it to the full board, or return it to ${firstName(coordinator)}.`
      : `You can change any point or comment on it for ${firstName(coordinator)}, then send the letter to the `
        + "study team, send the study to the full board, or return the letter.",
  };
}
