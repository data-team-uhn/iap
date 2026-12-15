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

import { act, renderHook, waitFor } from "@testing-library/react";

import { jsonResponse, stubFetch, type StubbedRequest } from "@iap/frontend-commons/fetch.fixture";
import { useProfilePreference } from "@iap/user-profiles/useProfilePreference";

// A profile holding one preference, as the profile API serves it
const profile = (values: string[]) => jsonResponse({ account: "jdoe", external: false, idp: "", principals: [],
  fields: [ { name: "intro", label: "Dashboard introduction", kind: "preference", dataType: "text", required: false,
    multiple: false, usable: true, readable: true, editable: true, provenance: "local", values } ] });
const saved = (status: "success" | "error") => jsonResponse({ status, forbidden: false, changed: [], refused: {} });
const isSave = (request: StubbedRequest) => request.method === "POST";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useProfilePreference", () => {
  it("has no value until the profile has been read, then the recorded one", async () => {
    stubFetch(() => profile([ "hidden" ]));

    const { result } = renderHook(() => useProfilePreference("intro"));

    expect(result.current[0]).toBeUndefined();
    await waitFor(() => expect(result.current[0]).toBe("hidden"));
  });

  it("reads as empty when nothing is recorded, the field is unknown, or the profile cannot be read", async () => {
    stubFetch(() => profile([]));
    const unset = renderHook(() => useProfilePreference("intro"));
    await waitFor(() => expect(unset.result.current[0]).toBe(""));

    const unknown = renderHook(() => useProfilePreference("other"));
    await waitFor(() => expect(unknown.result.current[0]).toBe(""));

    stubFetch(() => jsonResponse({}, 500));
    const failed = renderHook(() => useProfilePreference("intro"));
    await waitFor(() => expect(failed.result.current[0]).toBe(""));
  });

  it("shows a change at once and saves it to the profile", async () => {
    const fetchMock = stubFetch(request => (isSave(request) ? saved("success") : profile([])));
    const { result } = renderHook(() => useProfilePreference("intro"));
    await waitFor(() => expect(result.current[0]).toBe(""));

    let took: boolean | undefined;
    await act(async () => {
      took = await result.current[1]("hidden");
    });

    expect(result.current[0]).toBe("hidden");
    expect(took).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith("/system/iap/profile", expect.objectContaining({
      method: "POST", body: "intro=hidden" }));
  });

  it("keeps a change for this page when the save is refused or fails", async () => {
    stubFetch(request => (isSave(request) ? saved("error") : profile([])));
    const refused = renderHook(() => useProfilePreference("intro"));
    await waitFor(() => expect(refused.result.current[0]).toBe(""));
    let took: boolean | undefined;
    await act(async () => {
      took = await refused.result.current[1]("hidden");
    });
    expect(took).toBe(false);
    expect(refused.result.current[0]).toBe("hidden");

    stubFetch(request => (isSave(request) ? jsonResponse({}, 500) : profile([])));
    const failed = renderHook(() => useProfilePreference("intro"));
    await waitFor(() => expect(failed.result.current[0]).toBe(""));
    await act(async () => {
      took = await failed.result.current[1]("hidden");
    });
    expect(took).toBe(false);
    expect(failed.result.current[0]).toBe("hidden");
  });

  it("lets a change made while the profile is being read stand over what the profile held", async () => {
    let answer: (response: Response) => void = () => undefined;
    stubFetch(request => (isSave(request) ? saved("success")
      : new Promise<Response>(resolve => { answer = resolve; })));
    const { result } = renderHook(() => useProfilePreference("intro"));

    await act(async () => {
      await result.current[1]("hidden");
    });
    await act(async () => {
      answer(profile([]));
    });

    expect(result.current[0]).toBe("hidden");
  });

  it("drops a profile that arrives after the component is gone", async () => {
    let answer: (response: Response) => void = () => undefined;
    stubFetch(() => new Promise<Response>(resolve => { answer = resolve; }));
    const { result, unmount } = renderHook(() => useProfilePreference("intro"));

    unmount();
    await act(async () => {
      answer(profile([ "hidden" ]));
    });

    expect(result.current[0]).toBeUndefined();
  });
});
