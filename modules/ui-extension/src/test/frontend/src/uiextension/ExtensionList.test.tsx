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

import { ExtensionList, type Extension } from "@iap/ui-extension/ExtensionList";

// An extension whose component shows its name and the `ext:data` of the extension it is given
const extension = (name: string, extra: Record<string, unknown> = {}): Extension => ({
  "ext:name": name,
  "ext:render": ({ extension: own }: { extension: Extension }) => (
    <div>{`${name}:${String(own["ext:data"] ?? "")}`}</div>
  ),
  ...extra,
});

describe("ExtensionList", () => {
  it("renders each extension's component, in the order given", () => {
    const { container } = render(<ExtensionList extensions={[extension("First"), extension("Second")]} />);

    expect(container.textContent).toBe("First:Second:");
  });

  it("hands each component its own extension", () => {
    render(<ExtensionList extensions={[extension("Widget", { "ext:data": 7 })]} />);

    expect(screen.getByText("Widget:7")).toBeInTheDocument();
  });

  it("skips an extension that has no render component", () => {
    const { container } = render(<ExtensionList extensions={[{ "ext:name": "Broken" }, extension("Fine")]} />);

    expect(container.textContent).toBe("Fine:");
  });

  it("keeps an extension's state when one before it leaves the list", () => {
    function Counter() {
      const [ count, setCount ] = useState(0);
      return <button onClick={() => setCount(count + 1)}>{`Count ${count}`}</button>;
    }
    const first = extension("First", { "@path": "/Extensions/First" });
    const counter = { "ext:render": Counter, "@path": "/Extensions/Counter" };
    const { rerender } = render(<ExtensionList extensions={[first, counter]} />);
    fireEvent.click(screen.getByRole("button", { name: "Count 0" }));

    rerender(<ExtensionList extensions={[counter]} />);

    expect(screen.getByRole("button", { name: "Count 1" })).toBeInTheDocument();
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<ExtensionList extensions={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
