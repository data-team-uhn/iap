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

import { useState } from "react";

import { fireEvent, render, screen } from "@testing-library/react";

import { useFocusAfterRemoval } from "@iap/frontend-commons/useFocusAfterRemoval";

// A list whose items each have a button that opens them and one that removes them. What `kept` names stays.
function Names({ initial, kept }: { initial: string[]; kept?: string }) {
  const [ names, setNames ] = useState(initial);
  const { list, fallback, noteRemoval } = useFocusAfterRemoval<HTMLUListElement, HTMLButtonElement>(names);
  return (
    <>
      <button ref={fallback} onClick={() => setNames(present => [ ...present, "Dana" ])}>Add</button>
      <ul ref={list}>
        { names.map(name => (
          <li key={name}>
            <button>{`Open ${name}`}</button>
            <button onClick={() => {
              noteRemoval(name);
              setNames(present => present.filter(other => other !== name || other === kept));
            }}>
              {`Remove ${name}`}
            </button>
          </li>
        )) }
      </ul>
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });

const press = (name: string) => {
  button(name).focus();
  fireEvent.click(button(name));
};

describe("useFocusAfterRemoval", () => {
  it("moves to the button that removes the item now in its place", () => {
    render(<Names initial={[ "Ana", "Ben", "Cleo" ]} />);

    press("Remove Ben");

    expect(button("Remove Cleo")).toHaveFocus();
  });

  it("moves to the item before when the last one goes", () => {
    render(<Names initial={[ "Ana", "Ben" ]} />);

    press("Remove Ben");

    expect(button("Remove Ana")).toHaveFocus();
  });

  it("moves to the fallback once the list is empty", () => {
    render(<Names initial={[ "Ana" ]} />);

    press("Remove Ana");

    expect(button("Add")).toHaveFocus();
  });

  it("leaves the focus alone while the item is still there", () => {
    render(<Names initial={[ "Ana", "Ben" ]} kept="Ana" />);

    button("Add").focus();
    fireEvent.click(button("Remove Ana"));

    expect(button("Add")).toHaveFocus();
  });

  it("leaves the focus alone when the list changes without a removal", () => {
    render(<Names initial={[ "Ana", "Ben" ]} />);

    press("Add");

    expect(button("Remove Dana")).toBeInTheDocument();
    expect(button("Add")).toHaveFocus();
  });
});
