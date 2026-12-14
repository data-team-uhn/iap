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

import { NotAuthenticatedError } from "@iap/frontend-commons/reLogin";
import {
  conflictReasonOf,
  describeRequestFailure,
  isRefusal,
  messageOf,
  readJson,
  readOutcome,
  RequestError,
  UnreadableResponseError,
} from "@iap/frontend-commons/requestFailure";

// describeRequestFailure logs every failure it describes
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => { /* kept out of the test output */ });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("RequestError", () => {
  it("carries the status, and no reason phrase", () => {
    const error = new RequestError(503);

    expect(error.status).toBe(503);
    expect(error.message).toBe("HTTP 503");
    expect(error).toBeInstanceOf(Error);
  });
});

describe("a refusal", () => {
  it("is the server saying why it will not, which describing it passes on", () => {
    const refusal = new RequestError(409, "Version 2.0 is already active");

    expect(refusal.message).toBe("Version 2.0 is already active");
    expect(refusal.reason).toBe("Version 2.0 is already active");
    expect(describeRequestFailure(refusal)).toBe("Version 2.0 is already active");
    expect(isRefusal(refusal)).toBe(true);
  });

  it("is not a failure without a reason, a server error, or anything else", () => {
    expect(isRefusal(new RequestError(409))).toBe(false);
    expect(isRefusal(new RequestError(500, "Cannot update it"))).toBe(false);
    expect(isRefusal(new Error("Refused"))).toBe(false);
  });
});

describe("a conflict", () => {
  it("is a 409, whose reason says what in the target's state refuses it", () => {
    expect(conflictReasonOf(new RequestError(409, "It is referenced in 2 submissions"))).toBe(
      "It is referenced in 2 submissions");
  });

  it("is not any other refusal or failure", () => {
    expect(conflictReasonOf(new RequestError(403, "You may not delete this"))).toBeUndefined();
    expect(conflictReasonOf(new Error("Conflict"))).toBeUndefined();
  });
});

describe("messageOf", () => {
  it("takes an Error at its word", () => {
    expect(messageOf(new Error("something specific"))).toBe("something specific");
  });

  it("makes do with whatever else was thrown", () => {
    expect(messageOf("connection reset")).toBe("connection reset");
    expect(messageOf(undefined)).toBe("undefined");
    expect(messageOf({ toString: () => "an object with opinions" })).toBe("an object with opinions");
  });

  it("says nothing of its own when an Error carries no message", () => {
    expect(messageOf(new Error())).toBe("");
  });
});

describe("describeRequestFailure", () => {
  it("logs the original alongside whatever it says", () => {
    const original = new RequestError(500);

    describeRequestFailure(original);

    expect(logged).toHaveBeenCalledWith("A request failed", original);
  });

  describe("when the request never completed", () => {
    it("blames the connection when the browser reports being offline", () => {
      vi.stubGlobal("navigator", { onLine: false });

      expect(describeRequestFailure(new TypeError("Failed to fetch")))
        .toBe("You appear to be offline. Check your connection, then try again.");
    });

    it("blames the server when the browser believes it is online", () => {
      vi.stubGlobal("navigator", { onLine: true });

      const message = describeRequestFailure(new TypeError("Failed to fetch"));

      expect(message).toContain("The server could not be reached");
      expect(message).toContain("Try again in a moment.");
      expect(message).not.toContain("Failed to fetch");
    });
  });

  it("says a response could not be read when a page came back instead of data", () => {
    expect(describeRequestFailure(new UnreadableResponseError()))
      .toBe("The server's response could not be read. Reload and try again.");
  });

  it("says the session has expired when it could not be recovered", () => {
    expect(describeRequestFailure(new NotAuthenticatedError("Not authenticated: /data.json")))
      .toBe("Your session has expired. Sign in again, then retry.");
  });

  it("says a response could not be read when it did not parse", () => {
    expect(describeRequestFailure(new SyntaxError("Unexpected token < in JSON at position 0")))
      .toBe("The server's response could not be read. Reload and try again.");
  });

  describe("when the server answered with a status", () => {
    it.each([
      [401, "Your session has expired. Sign in again, then retry."],
      [403, "You do not have permission to do this. (HTTP 403)"],
      [404, "It could not be found on the server - someone may have deleted or moved it. (HTTP 404)"],
      [409, "This conflicts with a more recent change. Reload and try again. (HTTP 409)"],
      [400, "The server rejected this. (HTTP 400)"],
      [418, "The server rejected this. (HTTP 418)"],
    ])("describes %i", (status, expected) => {
      expect(describeRequestFailure(new RequestError(status))).toBe(expected);
    });

    it.each([500, 502, 503])("blames the server for %i, and suggests waiting", status => {
      const message = describeRequestFailure(new RequestError(status));

      expect(message).toContain("The server ran into a problem");
      expect(message).toContain(`(HTTP ${status})`);
    });
  });

  describe("when the failure is none of the above", () => {
    it("passes on an ordinary Error's message", () => {
      expect(describeRequestFailure(new Error("something specific")))
        .toBe("Something went wrong: something specific");
    });

    it("copes with a rejection that was not an Error at all", () => {
      expect(describeRequestFailure("connection reset"))
        .toBe("Something went wrong: connection reset");
    });
  });
});

describe("readJson", () => {
  let warned: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warned = vi.spyOn(console, "warn").mockImplementation(() => { /* kept out of the test output */ });
  });

  it("reads the data a response carries", async () => {
    await expect(readJson(new Response('{"title":"Leave"}', { status: 200 }))).resolves.toEqual({ title: "Leave" });
    expect(warned).not.toHaveBeenCalled();
  });

  it("fails a login page as an expired session, without reading it", async () => {
    const json = vi.fn();
    const loginPage = { ok: true, status: 200, url: `${window.location.origin}/login?resource=/data.json`, json };

    await expect(readJson(loginPage as unknown as Response)).rejects.toBeInstanceOf(NotAuthenticatedError);
    expect(json).not.toHaveBeenCalled();
  });

  it("fails any other page as unreadable, and logs its status for a developer", async () => {
    // A proxy can answer 200 with a page of its own, which no status check catches
    const page = "<html><body>Down for maintenance</body></html>";

    const failure = readJson(new Response(page, { status: 200, headers: { "Content-Type": "text/html" } }));

    await expect(failure).rejects.toBeInstanceOf(UnreadableResponseError);
    await expect(failure).rejects.toThrow("The server's response could not be read. Reload and try again.");
    expect(warned).toHaveBeenCalledWith("Expected data, got a page (HTTP 200)", "");
  });

  it("passes on a body that stopped arriving, as the connection failure it is", async () => {
    const dropped = new Response(new ReadableStream({
      start(controller) {
        controller.error(new TypeError("network error"));
      },
    }));

    const failure = readJson(dropped);

    await expect(failure).rejects.toBeInstanceOf(TypeError);
    await expect(failure.catch(describeRequestFailure)).resolves.toContain("The server could not be reached");
    expect(warned).not.toHaveBeenCalled();
  });
});

describe("readOutcome", () => {
  let warned: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warned = vi.spyOn(console, "warn").mockImplementation(() => { /* kept out of the test output */ });
  });

  it("reads the outcome a refusal states, whatever its HTTP status", async () => {
    const conflict = new Response('{"status":"conflict","status.message":"Changed meanwhile"}', { status: 409 });

    await expect(readOutcome(conflict)).resolves.toEqual({ status: "conflict", "status.message": "Changed meanwhile" });
    expect(warned).not.toHaveBeenCalled();
  });

  it("answers null for a page, and logs its status", async () => {
    const page = new Response("<html><body>Bad gateway</body></html>", { status: 502 });

    await expect(readOutcome(page)).resolves.toBeNull();
    expect(warned).toHaveBeenCalledWith("Expected data, got a page (HTTP 502)", "");
  });

  it("answers null for data that states no outcome", async () => {
    await expect(readOutcome(new Response("null", { status: 200 }))).resolves.toBeNull();
    await expect(readOutcome(new Response('{"status":404}', { status: 200 }))).resolves.toBeNull();
    expect(warned).toHaveBeenCalledTimes(2);
  });
});
