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

import { TOUR_AGAIN, type TourStep } from "@iap/frontend-commons/components/GuidedTour";

// The steps of the tour of the workspace, as the width of the screen and the submission have them. A step
// whose target is not on screen is passed over, such as the suggestions before the AI read anything.
export function getTourSteps(editable: boolean, narrow: boolean): TourStep[] {
  const side = narrow ? "[data-tour='side-tabs']" : "[data-tour='side']";
  const sidePlacement = narrow ? "bottom" : "left-start";
  const contents = { target: "[data-tour='contents']", placement: narrow ? "bottom" : "right-start" } as const;
  const steps = { target: "[data-tour='steps']", placement: "top", title: "One part after another" } as const;
  if (!editable) {
    return [
      { ...contents, title: "The submission", text: "Its documents and the sections of its form. Select one to read it." },
      { ...steps, text: "Back and Next take you through the parts in order." },
      { target: side, placement: sidePlacement, title: "Review status",
        text: "Where each approval stands, and what the reviewers said." },
      TOUR_AGAIN,
    ];
  }
  return [
    { ...contents, title: "Your submission",
      text: "Its documents, then the sections of its form. Select one to go to it. Each says what is still needed." },
    { target: "[data-tour='page-title']", placement: "bottom-start", title: "The part you are on",
      text: "Upload its document or answer its questions. Each answer is saved as you go." },
    { target: "[data-tour='suggestion']", placement: "bottom-end", title: "Answers suggested by AI",
      text: "A dashed frame marks an answer the AI suggests from your document. Confirm it, or change it." },
    { ...steps,
      text: "Back and Next take you through the parts in order. Once you upload your document, the AI can read it from "
        + "here. After the last part, you send the submission from here." },
    { target: side, placement: sidePlacement, title: "AI notes",
      text: "The passage of your document each suggestion comes from. Before you send has what is left to do." },
    TOUR_AGAIN,
  ];
}
