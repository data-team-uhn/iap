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

import { ThemeProvider } from "@mui/material/styles";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import type { PdfViewerProps } from "@iap/documents-pdf-viewer/PdfViewer";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import { LocationProbe, probedPath } from "@iap/frontend-commons/location.fixture";
import { loadAnswerComponents } from "@iap/submissions/answers";
// Registers the text answer component, which a browser would fetch as an asset of its own
import "@iap/submissions/answers/TextAnswer";
import { loadRequirementComponents } from "@iap/submissions/requirements";
import type { ExtractionState, SubmissionForm } from "@iap/submissions/submissionForm";
import SubmissionWorkspace from "@iap/submissions/SubmissionWorkspace";
import { tagAware } from "@iap/tags/tagDefinitions.fixture";

import { SEND, SEND_LABEL, waitingOn } from "./workflowTasks.fixture";
import {
  AN_APPROVAL,
  PATH,
  PROTOCOL_PDF,
  aForm,
  aProtocol,
  aQuestion,
  aSection,
  aSubmission,
  withSuggestion,
} from "./workspace/study.fixture";

vi.mock("@iap/ui-extension/extensionManager", () => ({
  loadExtensions: vi.fn(() => Promise.resolve([])),
}));

// The viewer has tests of its own, so here it only says what it was asked to open
vi.mock("@iap/documents-pdf-viewer/PdfViewer", () => ({
  default: ({ url, title, page, selectedMarkId, onClose }: PdfViewerProps) => (
    <section aria-label={`PDF ${title ?? ""}`} data-url={url}>
      {`page ${page ?? "none"}, quote ${selectedMarkId ?? "none"}`}
      {onClose && <button type="button" onClick={onClose}>Close the document</button>}
    </section>
  ),
}));

// The page checks again this long after each check while a document is read
const RECHECK_MILLISECONDS = 3000;

const TITLE = "study/scope/title";
const TITLE_TEXT = "What is the title?";
const QUOTE = "METRO: Metformin to Reduce Delirium";
const SCOPE = "#study%2Fscope";

// The study once the AI suggested its title, in a form with one section left to answer by hand
function readStudy(overrides: Partial<SubmissionForm> = {}, value: string[] = []): SubmissionForm {
  return aSubmission({
    requirements: [
      aProtocol(),
      aForm([
        aSection("scope", "Scope", [ withSuggestion(aQuestion(TITLE, TITLE_TEXT, { value }), "METRO", QUOTE) ]),
        aSection("sites", "Sites", [ aQuestion("study/sites/lead", "Who leads it?") ]),
      ]),
      AN_APPROVAL,
    ],
    extraction: { status: "done", step: "answers" },
    ...overrides,
  });
}

interface FakeServer {
  form: SubmissionForm;
  // Whether a job is reading the documents
  reading: boolean;
  posts: { event: string; params: URLSearchParams }[];
}

// A server holding one submission. It records each event, then `onEvent` changes what it holds, or answers.
function serve(
  form: SubmissionForm, onEvent?: (event: string, server: FakeServer) => Response | undefined): FakeServer {
  const server: FakeServer = { form, reading: false, posts: [] };
  stubFetch(request => {
    if (request.method === "POST") {
      const event = /\.(\w+)\.json$/.exec(request.url)?.[1] ?? request.url;
      server.posts.push({ event, params: request.params });
      return onEvent?.(event, server) ?? jsonResponse({});
    }
    if (request.url.endsWith(".form.json")) {
      return jsonResponse(server.form);
    }
    if (request.url.includes("wf:instances")) {
      return jsonResponse(waitingOn(PATH, { send: SEND }));
    }
    return tagAware({
      "@path": PATH, "@name": "demo-1", "sling:resourceType": "sub/Submission", "title": "METRO", "tags": [ "draft" ],
      "jcr:created": "2026-07-01T10:00:00.000-04:00", "jcr:lastModified": "2026-07-02T10:00:00.000-04:00",
      "extractionStatus": server.reading ? "running" : server.form.extraction?.status,
    })(request);
  });
  return server;
}

function startReading(_event: string, server: FakeServer): undefined {
  server.reading = true;
}

const getEvents = (server: FakeServer) => server.posts.map(({ event }) => event);

function open(hash = "") {
  return render(
    // The AI's colours come from the theme
    <ThemeProvider theme={appTheme}>
      <MemoryRouter initialEntries={[ `${PATH}${hash}` ]}><SubmissionWorkspace /></MemoryRouter>
    </ThemeProvider>,
    { wrapper: NoticeProvider }
  );
}

const createUser = () => userEvent.setup({ advanceTimers: ms => vi.advanceTimersByTime(ms) });

// Lets the page make its next check of a running reading
const recheck = () => act(() => vi.advanceTimersByTimeAsync(RECHECK_MILLISECONDS));

const getContents = () => screen.getByRole("list", { name: "Parts of the submission" });
const getEntry = (label: RegExp) => within(getContents()).getByRole("button", { name: label });
const findPart = (label: string) => screen.findByRole("heading", { level: 2, name: label });
// A section's heading starts with the name of its form
const findSection = (label: string) =>
  screen.findByRole("heading", { level: 2, name: new RegExp(`^Front door ›\\s*${label}$`) });
const getAnswer = () => screen.getByRole("textbox", { name: /What is the title/ });
const getSide = () => screen.getByRole("complementary", { name: "Beside the submission" });
const findNote = () => screen.findByRole("article", { name: `AI note on: ${TITLE_TEXT}` });

beforeEach(async () => {
  window.localStorage.clear();
  // The tour opens by itself on a first visit, over everything else
  window.localStorage.setItem("iap.tour.submission-draft", "true");
  window.localStorage.setItem("iap.tour.submission-sent", "true");
  // Missing from jsdom, which lays nothing out
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal("CSS", { escape: (text: string) => text });
  await loadRequirementComponents();
  await loadAnswerComponents();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SubmissionWorkspace", () => {
  it("shows one part at a time, and goes through them in order", async () => {
    const user = createUser();
    serve(aSubmission({ readsDocuments: false }));

    open("#protocol");

    expect(await findPart("Study protocol")).toBeInTheDocument();
    expect(within(getContents()).getAllByRole("button").map(button => button.textContent))
      .toEqual([ "Study protocol", "Front door", "ScopeTo answer", "SitesTo answer" ]);
    await user.click(screen.getByRole("button", { name: "Next: Scope" }));
    expect(await findSection("Scope")).toBeInTheDocument();
    expect(screen.queryByText("Who leads it?")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next: Sites" }));
    expect(await findSection("Sites")).toBeInTheDocument();
    // Left without an answer, so now it is a warning
    expect(getEntry(/Scope/)).toHaveTextContent("Still to answer");
    // After the last part comes the request's own next step
    expect(await screen.findByRole("button", { name: SEND_LABEL })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to Scope" }));
    expect(await findSection("Scope")).toBeInTheDocument();
  });

  it("goes from a form's entry to its first section left to do", async () => {
    const user = createUser();
    serve(aSubmission({ readsDocuments: false }));

    open("#protocol");
    await user.click(await screen.findByRole("button", { name: "Front door" }));

    expect(await findSection("Scope")).toBeInTheDocument();
  });

  it("folds the contents and the panel beside the page away, and brings them back", async () => {
    const user = createUser();
    serve(aSubmission({ readsDocuments: false }));

    open("#protocol");
    await user.click(await screen.findByRole("button", { name: "Hide the contents" }));
    expect(screen.queryByRole("list", { name: "Parts of the submission" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show the submission contents" }));
    expect(getContents()).toBeInTheDocument();

    expect(screen.getByRole("separator", { name: "Resize the panel beside the page" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide this panel" }));
    expect(screen.queryByRole("complementary", { name: "Beside the submission" })).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize the panel beside the page" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show this panel" }));
    expect(getSide()).toBeInTheDocument();
  });

  it("opens the part the address names", async () => {
    serve(aSubmission({ readsDocuments: false }));

    open("#study%2Fsites");

    expect(await findSection("Sites")).toBeInTheDocument();
  });

  it("opens the first part left to do when the address names none", async () => {
    serve(aSubmission({ readsDocuments: false }));

    open("#%");

    expect(await findSection("Scope")).toBeInTheDocument();
  });

  it("says so when the submission cannot be read", async () => {
    stubFetch(() => jsonResponse({}, 404));

    open();

    expect(await screen.findByText("This submission could not be read")).toBeInTheDocument();
  });

  it("goes to the dashboard from the folder of all submissions", async () => {
    stubFetch(() => jsonResponse({ "@path": "/Submissions", "sling:resourceType": "sub/SubmissionsHomepage" }));

    render(
      <MemoryRouter initialEntries={[ "/Submissions" ]}><SubmissionWorkspace /><LocationProbe /></MemoryRouter>,
      { wrapper: NoticeProvider }
    );

    await waitFor(() => expect(probedPath()).toBe("/"));
  });

  it("says so when the request asks nothing", async () => {
    serve(aSubmission({ requirements: [] }));

    open();

    expect(await screen.findByText("This request asks nothing yet.")).toBeInTheDocument();
  });

  it("saves a suggestion once it is confirmed in the answer's own box", async () => {
    const user = createUser();
    const server = serve(readStudy(), (_event, held) => {
      held.form = readStudy({}, [ "METRO" ]);
      return undefined;
    });

    open(SCOPE);
    await user.click(await screen.findByRole("button", { name: "Confirm" }));

    expect(await within(getSide()).findByText("Matches your document")).toBeInTheDocument();
    expect(server.posts.map(({ event, params }) => [ event, params.get(TITLE) ])).toEqual([ [ "save", "METRO" ] ]);
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
  });

  it("is only to read once it was sent, with where its review stands", async () => {
    serve(readStudy({ editable: false }, [ "METRO" ]));

    open(SCOPE);

    expect(await screen.findByText("You can read this submission, but not change it.")).toBeInTheDocument();
    expect(getAnswer()).toBeDisabled();
    expect(screen.queryByRole("tab", { name: /Before you send/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Review status" })).toHaveAttribute("aria-selected", "true");
    expect(within(getSide()).getByRole("heading", { name: "Ethics approval" })).toBeInTheDocument();
  });
});

describe("reading the document from the workspace", () => {
  const CHECKED: ExtractionState = { status: "done", step: "checks" };

  it("is offered on the document's part, where it can be skipped", async () => {
    const user = createUser();
    const server = serve(aSubmission());

    open();

    expect(await findPart("Study protocol")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Read with AI" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(await findSection("Scope")).toBeInTheDocument();
    expect(getEvents(server)).toEqual([]);
  });

  it("is not offered before the document is uploaded", async () => {
    serve(aSubmission({ requirements: [ aProtocol([]) ] }));

    open();

    expect(await findPart("Study protocol")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Read with AI" })).not.toBeInTheDocument();
  });

  it("goes from the checks to the answers by itself, then shows what it suggests", async () => {
    const user = createUser();
    const server = serve(aSubmission(), startReading);

    open();
    await user.click(await screen.findByRole("button", { name: "Read with AI" }));

    expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(getEntry(/Scope/)).toBeDisabled();
    await waitFor(() => expect(getEvents(server)).toEqual([ "retryParse" ]));

    server.reading = false;
    server.form = aSubmission({ extraction: CHECKED });
    await recheck();
    await waitFor(() => expect(getEvents(server)).toEqual([ "retryParse", "runMainExtraction" ]));
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

    server.reading = false;
    server.form = readStudy();
    await recheck();
    expect(await within(getSide()).findByText(/The AI suggested 1 answer from your document/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(getEntry(/Scope/)).toHaveTextContent("1 to confirm");
    expect(server.posts).toHaveLength(2);
  });

  it("waits for the submitter when it stopped after the checks in an earlier visit", async () => {
    const user = createUser();
    const server = serve(aSubmission({ extraction: CHECKED }), startReading);

    open();

    expect(await findPart("Study protocol")).toBeInTheDocument();
    expect(getEvents(server)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Go on reading" }));
    await waitFor(() => expect(getEvents(server)).toEqual([ "runMainExtraction" ]));
  });

  it("can be stopped, and does not go on after that", async () => {
    const user = createUser();
    const server = serve(aSubmission(), (event, held) => {
      held.reading = event !== "stopProcessing";
      if (event === "stopProcessing") {
        held.form = aSubmission({ extraction: CHECKED });
      }
      return undefined;
    });

    open();
    await user.click(await screen.findByRole("button", { name: "Read with AI" }));
    await waitFor(() => expect(getEvents(server)).toEqual([ "retryParse" ]));
    await user.click(await screen.findByRole("button", { name: "Stop" }));

    expect(await screen.findByRole("button", { name: "Go on reading" })).toBeInTheDocument();
    expect(getEvents(server)).toEqual([ "retryParse", "stopProcessing" ]);
  });

  it("says why it failed, and tries again", async () => {
    const user = createUser();
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const server = serve(aSubmission({ extraction: {
      status: "failed", message: "The file is damaged.", retryable: true, detail: "daemon: bad xref" } }));

    open("#protocol");

    expect(await screen.findByText("The file is damaged.")).toBeInTheDocument();
    expect(info).toHaveBeenCalledWith(expect.any(String), "daemon: bad xref");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(getEvents(server)).toEqual([ "retryParse" ]));
  });

  it("says what is wrong with a document that cannot be used, and offers no other try", async () => {
    serve(aSubmission({ extraction: { ...CHECKED, blocked: true, message: "This is an invoice." } }));

    open("#protocol");

    expect(await screen.findByText("This is an invoice.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go on reading" })).not.toBeInTheDocument();
  });

  it("says why it could not start", async () => {
    const user = createUser();
    serve(aSubmission(), () => jsonResponse({ error: "The reader is busy." }, 409));

    open();
    await user.click(await screen.findByRole("button", { name: "Read with AI" }));

    expect(await screen.findByText("The reader is busy.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Read with AI" })).toBeInTheDocument();
  });
});

describe("the AI notes of the workspace", () => {
  it("picks a question's note with the question", async () => {
    const user = createUser();
    serve(readStudy());

    open(SCOPE);
    const note = await findNote();
    const pick = within(note).getByRole("button", { name: "AI suggestion" });
    expect(pick).toHaveAttribute("aria-pressed", "false");
    await user.click(getAnswer());

    expect(pick).toHaveAttribute("aria-pressed", "true");
    expect(within(note).getByText(`“${QUOTE}”`)).toBeInTheDocument();
    expect(within(note).getByText("Because of METRO.")).toBeInTheDocument();
  });

  it("opens the passage in the document under the form, until it is closed", async () => {
    const user = createUser();
    serve(readStudy());

    open(SCOPE);
    await user.click(await screen.findByRole("button", { name: "In the document, p. 2" }));

    const pdf = screen.getByRole("region", { name: "PDF p. 2" });
    expect(pdf).toHaveAttribute("data-url", PROTOCOL_PDF);
    expect(pdf).toHaveTextContent(`page 2, quote ${QUOTE}`);
    expect(getAnswer()).toBeInTheDocument();
    expect(screen.getByRole("separator", { name: "Resize the form and the document" })).toBeInTheDocument();
    await user.click(within(pdf).getByRole("button", { name: "Close the document" }));
    expect(screen.queryByRole("region", { name: "PDF p. 2" })).not.toBeInTheDocument();
  });

  it("shows the passage in the document itself when that is the part shown", async () => {
    const user = createUser();
    serve(readStudy());

    open("#protocol");
    const pdf = await screen.findByRole("region", { name: "PDF protocol.pdf" });
    expect(pdf).toHaveTextContent("page none, quote none");
    // It is the part itself, so it cannot be closed
    expect(within(pdf).queryByRole("button")).not.toBeInTheDocument();
    await user.click(within(getSide()).getByRole("button", { name: "AI suggestion" }));
    expect(pdf).toHaveTextContent(`page 2, quote ${QUOTE}`);

    await user.click(within(getSide()).getByRole("button", { name: TITLE_TEXT }));
    expect(await findSection("Scope")).toBeInTheDocument();
  });

  it("records that a passage does not support the answer", async () => {
    const user = createUser();
    const server = serve(readStudy());

    open(SCOPE);
    await user.click(await screen.findByRole("button", { name: "This passage does not support the answer" }));

    await waitFor(() => expect(getEvents(server)).toEqual([ "reviewExtraction" ]));
  });

  it("says what the document has when the answer differs", async () => {
    serve(readStudy({}, [ "Another title" ]));

    open(SCOPE);

    const note = await findNote();
    expect(within(note).getByText("You answered differently")).toBeInTheDocument();
    expect(within(note).getByText("METRO")).toBeInTheDocument();
  });

  it("stays folded away over a reload, and comes back on the tab asked for", async () => {
    const user = createUser();
    serve(readStudy());

    const { unmount } = open(SCOPE);
    await user.click(await screen.findByRole("button", { name: "Hide this panel" }));
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    unmount();

    open(SCOPE);
    await user.click(await screen.findByRole("button", { name: "Show Before you send" }));
    expect(within(getSide()).getByRole("heading", { name: "Still to answer" })).toBeInTheDocument();
  });
});

describe("what is left before sending", () => {
  it("lists the questions left, each leading to its place", async () => {
    const user = createUser();
    serve(readStudy());

    open("#protocol");
    await user.click(await screen.findByRole("tab", { name: /Before you send/ }));

    expect(within(getSide()).getAllByRole("heading").map(heading => heading.textContent))
      .toEqual([ "Still to answer", "AI suggestions to confirm" ]);
    await user.click(within(getSide()).getByRole("button", { name: "Who leads it?" }));
    expect(await findSection("Sites")).toBeInTheDocument();
  });

  it("leads to the document still to upload", async () => {
    const user = createUser();
    const [ , ...others ] = aSubmission().requirements;
    serve(aSubmission({ requirements: [ aProtocol([]), ...others ] }));

    open(SCOPE);
    await user.click(await screen.findByRole("tab", { name: /Before you send/ }));
    await user.click(within(getSide()).getByRole("button", { name: "Study protocol" }));

    expect(await findPart("Study protocol")).toBeInTheDocument();
  });

  it("says so when nothing is left", async () => {
    const user = createUser();
    serve(aSubmission({ requirements: [ aProtocol() ] }));

    open();
    await user.click(await screen.findByRole("tab", { name: "Before you send" }));

    expect(screen.getByText("Nothing is left to do. You can send your submission.")).toBeInTheDocument();
  });
});

describe("SubmissionWorkspace on a phone", () => {
  beforeEach(() => {
    // MUI reads the width of the screen through matchMedia, which jsdom lacks
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(),
    }));
  });

  it("shows the part or the notes, one at a time", async () => {
    const user = createUser();
    serve(readStudy());

    open(SCOPE);

    expect(await findSection("Scope")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /AI notes/ }));
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();

    // The question a note is about is not on screen, so the note leads to it
    await user.click(screen.getByRole("button", { name: TITLE_TEXT }));
    expect(await findSection("Scope")).toBeInTheDocument();
  });

  it("chooses the part from a list", async () => {
    const user = createUser();
    serve(readStudy());

    open(SCOPE);
    await user.click(await screen.findByRole("combobox", { name: "Part of the submission" }));
    await user.click(screen.getByRole("option", { name: "Sites" }));

    expect(await findSection("Sites")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to Scope" })).toHaveTextContent("Back");
  });
});
