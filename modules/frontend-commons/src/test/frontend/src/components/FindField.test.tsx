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

import FindField from "@iap/frontend-commons/components/FindField";

function renderField(props: Partial<Parameters<typeof FindField>[0]> = {}) {
  const onQuery = vi.fn();
  const onPrevious = vi.fn();
  const onNext = vi.fn();
  render(
    <FindField
      query="" label="Search this page" onQuery={onQuery} onPrevious={onPrevious} onNext={onNext} {...props}
    />
  );
  return { onQuery, onPrevious, onNext, field: screen.getByRole("textbox", { name: "Search this page" }) };
}

describe("FindField", () => {
  it("offers only the field while there is no query", () => {
    renderField();

    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("takes the focus when asked to", () => {
    const { field } = renderField({ focusOnMount: true });

    expect(field).toHaveFocus();
  });

  it("reports what the user types", async () => {
    const { onQuery, field } = renderField();

    await userEvent.type(field, "a");

    expect(onQuery).toHaveBeenCalledWith("a");
  });

  it.each([
    [ "{Enter}", "onNext" as const, "onPrevious" as const ],
    [ "{Shift>}{Enter}{/Shift}", "onPrevious" as const, "onNext" as const ],
    [ "{ArrowDown}", "onNext" as const, "onPrevious" as const ],
    [ "{ArrowUp}", "onPrevious" as const, "onNext" as const ],
  ])("on %s calls %s, not %s", async (keys, called, other) => {
    const { field, ...handlers } = renderField({ query: "a", total: 3 });

    await userEvent.type(field, keys, { initialSelectionStart: 1, initialSelectionEnd: 1 });

    expect(handlers[called]).toHaveBeenCalledOnce();
    expect(handlers[other]).not.toHaveBeenCalled();
  });

  it("does not step while nothing is found", async () => {
    const { onPrevious, onNext, field } = renderField({ query: "a", total: 0 });

    await userEvent.type(field, "{Enter}{ArrowDown}{ArrowUp}", { initialSelectionStart: 1, initialSelectionEnd: 1 });

    expect(onPrevious).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("clears on Escape and on the clear button", async () => {
    const { onQuery, field } = renderField({ query: "a", total: 3 });

    await userEvent.type(field, "{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Clear the search" }));

    expect(onQuery).toHaveBeenCalledTimes(2);
    expect(onQuery).toHaveBeenLastCalledWith("");
  });

  it("gives the focus back to the field when the clear button goes with the query", async () => {
    const { field } = renderField({ query: "a", total: 3 });

    await userEvent.click(screen.getByRole("button", { name: "Clear the search" }));

    expect(field).toHaveFocus();
  });

  it("steps with the previous and next buttons", async () => {
    const { onPrevious, onNext } = renderField({ query: "a", total: 3, position: 2 });

    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).toHaveBeenCalledOnce();
    expect(onNext).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalledOnce();
  });

  it.each([
    [ { total: 12, position: 3 }, "3 of 12" ],
    [ { total: 12 }, "12 found" ],
    [ { total: 0 }, "Not found" ],
    [ { total: 0, busy: true }, "Looking…" ],
  ])("says %j as %s", (counts, said) => {
    renderField({ query: "a", ...counts });

    expect(screen.getByRole("status")).toHaveTextContent(said);
    // Seen too, not only read out
    expect(screen.getAllByText(said)).toHaveLength(2);
  });

  it("says nothing before the search has counted", () => {
    renderField({ query: "a" });

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });
});
