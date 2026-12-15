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

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import NewSubmissionButton from "@iap/submissions/NewSubmissionButton";
import { SCHEMAS_URL } from "@iap/submissions/schemaModel";

import { SCHEMAS } from "./schemas.fixture";

const CREATE_ROUTE = "POST /Submissions.create.json";

const SUBMISSION_PATH = "/Submissions/aLongWeekend";

const CREATED = jsonResponse({ status: "created", path: SUBMISSION_PATH }, 201);

// Two kinds of submission open, for the submitter to choose between
const TWO_KINDS = { ...SCHEMAS, trip: { ...SCHEMAS.timeOffRequest, "@path": "/Schemas/trip", "@name": "trip",
  "title": "Business trip", "v1": { ...SCHEMAS.timeOffRequest.v1, "@path": "/Schemas/trip/v1" } } };

function stubServer(schemas: unknown, created: Response = CREATED) {
  return stubFetch({ [SCHEMAS_URL]: jsonResponse(schemas), [CREATE_ROUTE]: created });
}

function renderButton(onCreated: (path: string) => void = () => {}) {
  render(<NewSubmissionButton onCreated={onCreated} />, { wrapper: NoticeProvider });
}

const button = () => screen.getByRole("button", { name: /New submission/ });

const creations = () => vi.mocked(fetch).mock.calls.filter(([ , init ]) => init?.method === "POST").length;

// Waits until the button knows what is open, which decides whether it asks
async function schemasRead() {
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.map(call => call[0])).toContain(SCHEMAS_URL));
}

async function chooseAndCreate() {
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.click((await dialog.findAllByRole("radio"))[0]);
  await userEvent.click(dialog.getByRole("button", { name: "Create" }));
}

describe("NewSubmissionButton", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("raises a submission at once when only one kind is open, without asking", async () => {
    const created = vi.fn();
    stubServer(SCHEMAS);

    renderButton(created);
    await schemasRead();
    await userEvent.click(button());

    await waitFor(() => expect(created).toHaveBeenCalledWith(SUBMISSION_PATH));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("raises a submission of the schema version given, though several kinds are open", async () => {
    const created = vi.fn();
    stubServer(TWO_KINDS);

    render(<NewSubmissionButton onCreated={created} schemaVersion="/Schemas/trip/v1" />, { wrapper: NoticeProvider });
    await userEvent.click(button());

    await waitFor(() => expect(created).toHaveBeenCalledWith(SUBMISSION_PATH));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const [ , init ] = vi.mocked(fetch).mock.calls.find(([ , sent ]) => sent?.method === "POST")!;
    expect((init?.body as URLSearchParams).get("schemaVersion")).toBe("/Schemas/trip/v1");
  });

  it("is drawn as the way to start, under the name it is given", () => {
    stubServer(SCHEMAS);

    render(<NewSubmissionButton onCreated={vi.fn()} start name="Start a study" />, { wrapper: NoticeProvider });

    expect(screen.getByRole("button", { name: "Start a study" })).toHaveTextContent("Start");
    expect(screen.queryByRole("button", { name: /New submission/ })).not.toBeInTheDocument();
  });

  it("asks which kind to raise when several are open, and closes once it is raised", async () => {
    const created = vi.fn();
    stubServer(TWO_KINDS);

    renderButton(created);
    await schemasRead();
    await userEvent.click(button());
    await chooseAndCreate();

    await waitFor(() => expect(created).toHaveBeenCalledWith(SUBMISSION_PATH));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("asks while it does not yet know what is open, rather than wait", async () => {
    stubFetch({ [SCHEMAS_URL]: () => new Promise<Response>(() => {}) });

    renderButton();
    await userEvent.click(button());

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(creations()).toBe(0);
  });

  it("says when the submission could not be raised, and can be pressed again", async () => {
    const created = vi.fn();
    stubServer(SCHEMAS, jsonResponse({ error: "Closed for the holidays" }, 403));

    renderButton(created);
    await schemasRead();
    await userEvent.click(button());

    expect(await screen.findByText("Closed for the holidays")).toBeInTheDocument();
    expect(created).not.toHaveBeenCalled();
    await waitFor(() => expect(button()).toBeEnabled());
  });

  it("reports an empty path when the engine created nothing to open", async () => {
    const created = vi.fn();
    stubServer(SCHEMAS, jsonResponse({ status: "completed" }));

    renderButton(created);
    await schemasRead();
    await userEvent.click(button());

    await waitFor(() => expect(created).toHaveBeenCalledWith(""));
  });

  it("raises nothing when the dialog is cancelled", async () => {
    const created = vi.fn();
    stubServer(TWO_KINDS);

    renderButton(created);
    await schemasRead();
    await userEvent.click(button());
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(created).not.toHaveBeenCalled();
    expect(creations()).toBe(0);
  });
});
