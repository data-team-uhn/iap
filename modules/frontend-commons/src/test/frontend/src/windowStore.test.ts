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

import { act, renderHook } from "@testing-library/react";

import { createWindowStore, useWindowStore } from "@iap/frontend-commons/windowStore";

const KEY = "__iapTestStore";

describe("createWindowStore", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, KEY);
  });

  it("creates the value on first use, once, for every store under the same key", () => {
    const initial = vi.fn(() => ({ count: 0 }));
    // Two copies, as two bundles each built with their own copy of the module would create
    const one = createWindowStore(KEY, initial);
    const other = createWindowStore(KEY, initial);

    expect(initial).not.toHaveBeenCalled();
    expect(other.get()).toBe(one.get());
    expect(initial).toHaveBeenCalledTimes(1);
  });

  it("tells the subscribers of every copy when the value is replaced, until they unsubscribe", () => {
    const one = createWindowStore(KEY, () => 0);
    const other = createWindowStore(KEY, () => 0);
    const heard = vi.fn();
    const unsubscribe = other.subscribe(heard);

    one.set(1);
    expect(other.get()).toBe(1);
    expect(heard).toHaveBeenCalledTimes(1);

    unsubscribe();
    one.set(2);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("keeps the subscribers of different keys apart", () => {
    const one = createWindowStore(KEY, () => 0);
    const elsewhere = createWindowStore(`${KEY}Elsewhere`, () => 0);
    const heard = vi.fn();
    elsewhere.subscribe(heard);

    one.set(1);

    expect(heard).not.toHaveBeenCalled();
    Reflect.deleteProperty(window, `${KEY}Elsewhere`);
  });
});

describe("useWindowStore", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, KEY);
  });

  it("renders the value, and renders again when it is replaced", () => {
    const store = createWindowStore(KEY, () => "before");
    const { result } = renderHook(() => useWindowStore(store));
    expect(result.current).toBe("before");

    act(() => store.set("after"));

    expect(result.current).toBe("after");
  });
});
