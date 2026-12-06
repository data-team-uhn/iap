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
import userEvent from "@testing-library/user-event";

import PartNavigation from "@iap/submissions/PartNavigation";
import { FORM_REQUIREMENT_TYPE, type Requirement } from "@iap/submissions/submissionForm";

const part = (name: string, label: string): Requirement => ({ name, label, path: `/Schemas/S/1/${name}`,
  type: FORM_REQUIREMENT_TYPE, items: [] }) as Requirement;
const ABOUT = part("about", "About the study");
const CONSENT = part("consent", "Consent");

describe("PartNavigation", () => {
  it("goes back and on, each way named by the part it leads to", async () => {
    const onGo = vi.fn();
    render(<PartNavigation previous={ABOUT} next={CONSENT} at={1} count={3} onGo={onGo} />);

    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back to About the study" }));
    await userEvent.click(screen.getByRole("button", { name: "Next, Consent" }));

    expect(onGo.mock.calls.map(([ to ]) => (to as Requirement).name)).toEqual([ "about", "consent" ]);
    expect(screen.getByText("Next: Consent")).toBeInTheDocument();
  });

  it("offers the request's next step where no part comes after", () => {
    render(<PartNavigation previous={ABOUT} at={2} count={3} onGo={vi.fn()} step={<button>Send for review</button>} />);

    expect(screen.getByRole("button", { name: "Send for review" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Next/ })).not.toBeInTheDocument();
  });

  it("says only which way each goes on a phone, the contents above naming the parts", () => {
    render(<PartNavigation previous={ABOUT} next={CONSENT} at={1} count={3} onGo={vi.fn()} narrow />);

    expect(screen.getByText("Back")).toBeInTheDocument();
    expect(screen.getByText("Next")).toBeInTheDocument();
  });

  it("shows the step alone where the parts are not gone through one by one", () => {
    render(<PartNavigation count={0} onGo={vi.fn()} step={<button>Send your answers</button>} />);

    expect(screen.getByRole("button", { name: "Send your answers" })).toBeInTheDocument();
    expect(screen.queryByText(/ of /)).not.toBeInTheDocument();
  });

  it("offers a part's own step in place of going on, which skipping goes on from", async () => {
    const onGo = vi.fn();
    const accept = vi.fn();
    render(<PartNavigation next={ABOUT} at={0} count={3} onGo={onGo}
      offer={{ note: "The AI can suggest answers from it.", action: <button onClick={accept}>Read with AI</button> }} />);

    expect(screen.getByText("The AI can suggest answers from it.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Next/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    await userEvent.click(screen.getByRole("button", { name: "Read with AI" }));

    expect(onGo).toHaveBeenCalledWith(ABOUT);
    expect(accept).toHaveBeenCalled();
  });

  it("holds the way on while a step runs, showing it instead", () => {
    render(<PartNavigation previous={ABOUT} next={CONSENT} at={1} count={3} onGo={vi.fn()}
      offer={{ note: "The AI can suggest answers from it.", action: <button>Read with AI</button> }}
      running={<span>The AI is reading your protocol</span>} />);

    expect(screen.getByText("The AI is reading your protocol")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText("2 of 3")).not.toBeInTheDocument();
    expect(screen.queryByText("The AI can suggest answers from it.")).not.toBeInTheDocument();
  });
});
