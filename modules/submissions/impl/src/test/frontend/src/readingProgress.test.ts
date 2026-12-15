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

import { getActiveStep, getFailedPhase, getPhase, isWaitingForNext } from "@iap/submissions/readingProgress";

describe("getPhase", () => {
  it("stays on parsing until the daemon has answered", () => {
    expect(getPhase({ parsed: false, reading: false }, 0)).toBe("parsing");
    expect(getPhase({}, 60_000)).toBe("parsing");
  });

  it("moves to digesting once the parse has ended and nobody has taken the reading", () => {
    expect(getPhase({ parsed: true, reading: false }, 0)).toBe("digesting");
  });

  it("stays on digesting while a job checks the documents", () => {
    expect(getPhase({ parsed: true, reading: true, step: "checks" }, 60_000)).toBe("digesting");
  });

  it("does not go back to digesting while the job that reads the forms is still queued", () => {
    expect(getPhase({ parsed: true, reading: false, step: "answers" }, 0)).toBe("extraction");
  });

  it("spends a while extracting, then checks, after a job has the reading", () => {
    expect(getPhase({ parsed: true, reading: true }, 0)).toBe("extraction");
    expect(getPhase({ parsed: true, reading: true }, 44_000)).toBe("extraction");
    expect(getPhase({ parsed: true, reading: true }, 45_000)).toBe("validation");
  });
});

describe("getFailedPhase", () => {
  it("is unset while the reading is still going", () => {
    expect(getFailedPhase({ status: "running", parsed: false })).toBeUndefined();
  });

  it("stops on parsing when the daemon rejected the document", () => {
    expect(getFailedPhase({ status: "failed", retryable: true, parsed: false })).toBe("parsing");
    expect(getFailedPhase({ status: "failed", parsed: false })).toBe("parsing");
  });

  it("stops on extraction when the model was the part that failed", () => {
    expect(getFailedPhase({ status: "failed", parsed: true })).toBe("extraction");
    expect(getFailedPhase({ status: "failed" })).toBe("extraction");
  });

  it("stops on digesting when the documents could not be checked", () => {
    expect(getFailedPhase({ status: "failed", parsed: true, step: "checks" })).toBe("digesting");
  });
});

describe("getActiveStep", () => {
  it("follows the phase while the reading is going", () => {
    expect(getActiveStep({ status: "running", parsed: true }, 0)).toBe(1);
  });

  it("stays on the step that failed", () => {
    expect(getActiveStep({ status: "failed", parsed: true }, 0)).toBe(2);
  });

  it("is past the last step once the answers are read", () => {
    expect(getActiveStep({ status: "done", parsed: true }, 0)).toBe(4);
    expect(getActiveStep({ status: "done", parsed: true, step: "answers" }, 0)).toBe(4);
  });

  it("waits before extraction once the documents are only checked", () => {
    const checked = { status: "done", parsed: true, step: "checks" } as const;
    expect(getActiveStep(checked, 0)).toBe(2);
    expect(isWaitingForNext(checked)).toBe(true);
    expect(isWaitingForNext({ ...checked, step: "answers" })).toBe(false);
    expect(isWaitingForNext({ ...checked, status: "running" })).toBe(false);
  });
});
