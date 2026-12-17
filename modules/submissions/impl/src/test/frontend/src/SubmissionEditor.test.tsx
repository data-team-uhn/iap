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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { PdfViewerProps } from "@iap/documents-pdf-viewer/PdfViewer";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import { validateUpload } from "@iap/frontend-commons/fileValidation";
import type { Enqueue } from "@iap/frontend-commons/useWorkQueue";
import { loadAnswerComponents } from "@iap/submissions/answers";
// Imported rather than fetched. In a browser each answer component arrives as its own asset, named
// by an extension on the AnswerComponent point, and registers itself as it is evaluated.
import "@iap/submissions/answers/BooleanAnswer";
import "@iap/submissions/answers/ChoiceAnswer";
import "@iap/submissions/answers/DateAnswer";
import "@iap/submissions/answers/NumberAnswer";
import "@iap/submissions/answers/TextAnswer";
import {
  clearRequirementComponents,
  registerRequirementComponent,
  type RequirementComponent,
  type RequirementComponentCandidate,
} from "@iap/submissions/requirementComponents";
import { loadRequirementComponents, registerBuiltinRequirementComponents } from "@iap/submissions/requirements";
import SubmissionEditor from "@iap/submissions/SubmissionEditor";
import {
  DOCUMENT_REQUIREMENT_TYPE,
  type DocumentRequirement,
  FORM_REQUIREMENT_TYPE,
  type FormItem,
  type FormRequirement,
  QUESTION,
  SECTION,
  type SubmissionForm,
} from "@iap/submissions/submissionForm";

import { NEEDS_APPROVAL, approval } from "./approvals.fixture";
import { aQueue, settle } from "./workQueue.fixture";

vi.mock("@iap/ui-extension/extensionManager", () => ({
  loadExtensions: vi.fn(() => Promise.resolve([])),
}));

// The file check has its own tests; here it passes every file unless a test says otherwise
vi.mock("@iap/frontend-commons/fileValidation", () => ({
  validateUpload: vi.fn(() => Promise.resolve(undefined)),
}));

// The viewer has its own tests; here it says which PDF it shows, and can be closed
vi.mock("@iap/documents-pdf-viewer/PdfViewer", () => ({
  default: function StandInViewer({ url, title, onClose }: PdfViewerProps) {
    return (
      <div role="dialog" aria-label={title}>
        {url}
        <button type="button" onClick={onClose}>Close the viewer</button>
      </div>
    );
  },
}));

// Settles the loads before the first render, so the editor draws the form rather than a spinner,
// and a field draws its input
beforeEach(async () => {
  await loadRequirementComponents();
  await loadAnswerComponents();
});

const PATH = "/Submissions/ab/cd/ef/0a1b2c3d-0000-0000-0000-000000000000";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function duration(value: string[] = []) {
  return {
    name: "duration", type: QUESTION, path: "details/duration", text: "Is this several days?",
    dataType: "text", minAnswers: 1, maxAnswers: 1, options: [], value,
  };
}

// Typed as the subtype that holds questions, since the generic Requirement declares no items
function details(items: FormItem[], overrides: Partial<FormRequirement> = {}): FormRequirement {
  return {
    name: "details", path: "/Schemas/timeOffRequest/v1/details", type: FORM_REQUIREMENT_TYPE, label: "Request details",
    items, ...overrides
  };
}

function endDate() {
  return {
    name: "endDate", type: QUESTION, path: "details/endDate", text: "Which day are you back?",
    dataType: "date", minAnswers: 1, maxAnswers: 1, options: [], value: [] as string[],
  };
}

function form(overrides: Partial<SubmissionForm> = {}): SubmissionForm {
  return {
    path: PATH,
    title: "A long weekend",
    editable: true,
    requirements: [ details([ duration() ], { description: "When and why." }) ],
    ...overrides,
  };
}

// Serves each read of the form in turn, so a test can say what the server reports after a save.
function serving(...reads: SubmissionForm[]) {
  let read = 0;
  return stubFetch(request => {
    if (request.method === "POST") {
      return jsonResponse({});
    }
    const next = reads[Math.min(read, reads.length - 1)];
    read += 1;
    return jsonResponse(next);
  });
}

// Refuses every save, as the server does once the request is no longer a draft: the request is
// not in a state that admits the save, which is a conflict rather than a refusal of the user.
function refusingSaves() {
  return stubFetch(request => request.method === "POST"
    ? jsonResponse({ error: "This request has been submitted and can no longer be changed" }, 409)
    : jsonResponse(form()));
}

describe("SubmissionEditor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows what the request asks and what it already answers", async () => {
    serving(form());

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText("A long weekend")).toBeInTheDocument();
    expect(screen.getByText("Request details")).toBeInTheDocument();
    expect(screen.getByLabelText(/several days/)).toBeInTheDocument();
  });

  it("shows how to finish the request below everything it asks", async () => {
    serving(form());

    render(<SubmissionEditor path={PATH} queue={aQueue()} finish={<button type="button">Send</button>} />);
    const send = await screen.findByRole("button", { name: "Send" });

    expect(send.compareDocumentPosition(screen.getByLabelText(/several days/)) & Node.DOCUMENT_POSITION_PRECEDING)
      .toBeTruthy();
  });

  it("saves an answer and shows what the server then asks", async () => {
    // The return-date question arrives with the next read of the form
    const withEndDate = form({
      requirements: [ details([ duration([ "multiple days" ]), endDate() ]) ],
    });
    const fetchMock = serving(form(), withEndDate);

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "multiple days");
    await userEvent.tab();

    expect(await screen.findByLabelText(/Which day are you back/)).toBeInTheDocument();
    const posted = fetchMock.mock.calls.find(([ , options ]) => (options as { method?: string })?.method === "POST");
    expect(posted?.[0]).toBe(`${PATH}.save.json`);
  });

  it("tells the page once an answer is saved", async () => {
    const changed = vi.fn();
    serving(form());

    render(<SubmissionEditor path={PATH} queue={aQueue()} onChanged={changed} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "multiple days");
    await userEvent.tab();

    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  });

  it("reports a refused save on the field it belongs to", async () => {
    refusingSaves();

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "half day");
    await userEvent.tab();

    expect(await screen.findByText("Not saved")).toBeInTheDocument();
  });

  it("tells the page nothing when a save is refused", async () => {
    const changed = vi.fn();
    refusingSaves();

    render(<SubmissionEditor path={PATH} queue={aQueue()} onChanged={changed} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "half day");
    await userEvent.tab();

    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
  });

  it("cannot be answered once the request is no longer the submitter's to change", async () => {
    serving(form({ editable: false }));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText(/can no longer be changed/)).toBeInTheDocument();
    expect(screen.getByLabelText(/several days/)).toBeDisabled();
  });

  it("shows a requirement it cannot complete, rather than dropping it", async () => {
    serving(form({
      requirements: [ {
        name: "ethics", path: "/Schemas/timeOffRequest/v1/ethics", type: "sch/EthicsRequirement", label: "Ethics"
      } ],
    }));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText("Ethics")).toBeInTheDocument();
    expect(screen.getByText(/cannot be completed here yet/)).toBeInTheDocument();
  });

  describe("drawing a kind of requirement another module registers", () => {
    const A_RESULT = "stored";

    // Shows the submission path it was handed, and queues a save and reports a change when pressed
    const Thing: RequirementComponent = ({ path, queueSave, onChanged }) => (
      <button type="button" onClick={() => {
        void queueSave(() => Promise.resolve(A_RESULT));
        onChanged();
      }}>{path}</button>
    );

    const Broken: RequirementComponent = () => {
      throw new Error("this kind of requirement is broken");
    };

    const candidateFor = (type: string, component: RequirementComponent): RequirementComponentCandidate =>
      requirement => (requirement.type === type ? [ component, 50 ] : null);

    function contributed(type: string) {
      return { name: type, path: `/Schemas/timeOffRequest/v1/${type}`, type, label: `A ${type}` };
    }

    afterEach(() => {
      clearRequirementComponents();
      registerBuiltinRequirementComponents();
      vi.restoreAllMocks();
    });

    it("draws it with the registered component, handing it the submission and the editor's callbacks", async () => {
      registerRequirementComponent(candidateFor("test/Thing", Thing));
      // Starts each piece of work at once, and keeps it
      const queued: Promise<unknown>[] = [];
      const queueSave: Enqueue = start => {
        const work = start();
        queued.push(work);
        return work;
      };
      const changed = vi.fn();
      const fetchMock = serving(form({ requirements: [ contributed("test/Thing") ] }));

      render(<SubmissionEditor path={PATH} queue={{ enqueue: queueSave, afterQueued: start => start() }}
        onChanged={changed} />);
      await userEvent.click(await screen.findByRole("button", { name: PATH }));

      expect(queued).toHaveLength(1);
      await expect(queued[0]).resolves.toBe(A_RESULT);
      expect(changed).toHaveBeenCalledTimes(1);
      // The form is read again
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    });

    it("reads the form after a component's change only once the saves queued before it have landed", async () => {
      registerRequirementComponent(candidateFor("test/Thing", Thing));
      const requirements = [ details([ duration() ]), contributed("test/Thing") ];
      const saves: ((response: Response) => void)[] = [];
      let reads = 0;
      stubFetch(({ method }) => {
        if (method === "POST") {
          return new Promise<Response>(respond => {
            saves.push(respond);
          });
        }
        reads += 1;
        return jsonResponse(form({ title: reads === 1 ? "Before" : "After the answer", requirements }));
      });

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.type(await screen.findByLabelText(/several days/), "half day");
      await userEvent.tab();
      await waitFor(() => expect(saves).toHaveLength(1));
      await userEvent.click(screen.getByRole("button", { name: PATH }));
      await settle();

      // The answer is still on its way, so a read now could miss it
      expect(reads).toBe(1);
      saves[0](jsonResponse({}));

      expect(await screen.findByText("After the answer")).toBeInTheDocument();
    });

    it("shows a component that fails to draw as a part it cannot complete, and draws the rest", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      registerRequirementComponent(candidateFor("test/Broken", Broken));
      serving(form({ requirements: [ contributed("test/Broken"), details([ duration() ]) ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByText("A test/Broken")).toBeInTheDocument();
      expect(screen.getByText(/cannot be completed here yet/)).toBeInTheDocument();
      expect(screen.getByLabelText(/several days/)).toBeInTheDocument();
    });
  });

  it("says who an approval needs, since somebody else grants it", async () => {
    serving(form({ requirements: [ approval() ] }));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText("Approval")).toBeInTheDocument();
    expect(screen.getByText(NEEDS_APPROVAL)).toBeInTheDocument();
  });

  describe("answering a document requirement", () => {
    const NOTE: DocumentRequirement = {
      name: "doctorsNote",
      path: "/Schemas/timeOffRequest/v1/doctorsNote",
      type: DOCUMENT_REQUIREMENT_TYPE,
      label: "Doctor's note",
      description: "A note covering the days you were unwell.",
      required: true,
      generated: false,
      acceptedFileTypes: [ "application/pdf", "image/png" ],
      template: "/Schemas/timeOffRequest/v1/doctorsNote/template",
      templateName: "Doctor's note.docx",
      attached: [],
    };

    const NOTE_FILE = { title: "note.pdf", path: "/Submissions/x/d1/v1/file/uploadedFile" };

    function asked(note: Partial<DocumentRequirement> = {}, overrides: Partial<SubmissionForm> = {}) {
      return form({ requirements: [ { ...NOTE, ...note } ], ...overrides });
    }

    function pick(name = "note.pdf", type = "application/pdf") {
      return new File([ "%PDF" ], name, { type });
    }

    it("offers to attach a file, with the types it takes and nothing else", async () => {
      serving(asked());

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      const input = await screen.findByLabelText(/Attach a file for "Doctor's note"/);
      expect(input).toHaveAttribute("accept", "application/pdf,image/png");
      expect(screen.queryByText(/Nothing attached yet/)).toBeNull();
      expect(screen.queryByRole("link")).toBeNull();
    });

    it("says nothing about types where the requirement names none", async () => {
      serving(asked({ acceptedFileTypes: [] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByLabelText(/Attach a file/)).not.toHaveAttribute("accept");
    });

    it("names what is already there, so a form reopened later does not look untouched", async () => {
      serving(asked({ attached: [ NOTE_FILE ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      const link = await screen.findByRole("link", { name: "note.pdf" });
      expect(link).toHaveAttribute("href", NOTE_FILE.path);
      expect(link).toHaveAttribute("download", "note.pdf");
      expect(screen.queryByText("Nothing attached yet")).toBeNull();
    });

    it("names an attachment with no file yet without linking it", async () => {
      serving(asked({ attached: [ { title: "note.pdf" } ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByText(/note\.pdf/)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "note.pdf" })).toBeNull();
    });

    it("offers a new version, not removal, while a file is attached", async () => {
      serving(asked({ attached: [ NOTE_FILE ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      const input = await screen.findByLabelText(/Upload a new version for "Doctor's note"/);
      expect(input).toHaveAttribute("accept", "application/pdf,image/png");
      expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
      expect(screen.queryByLabelText(/Attach a file/)).toBeNull();
    });

    it("tells the page once a document is attached", async () => {
      const changed = vi.fn();
      serving(asked(), asked({ attached: [ NOTE_FILE ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} onChanged={changed} />);
      await userEvent.upload(await screen.findByLabelText(/Attach a file/), pick());

      await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    });

    it("checks the file against the types the requirement takes before sending it", async () => {
      vi.mocked(validateUpload).mockResolvedValueOnce("note.txt is not a file of an accepted type: .pdf.");
      const fetchMock = serving(asked());

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      fireEvent.change(await screen.findByLabelText(/Attach a file/), { target: { files: [ pick("note.txt") ] } });

      expect(await screen.findByRole("alert")).toHaveTextContent("note.txt is not a file of an accepted type: .pdf.");
      expect(vi.mocked(validateUpload)).toHaveBeenCalledWith(
        expect.any(File), { accepted: [ "application/pdf", "image/png" ], timeoutMs: 30_000 });
      expect(fetchMock.mock.calls.some(call => call[0] === `${PATH}.attachDocument.json`)).toBe(false);
    });

    it("posts the file as an event on the submission, then reads the form again", async () => {
      const fetchMock = serving(asked(), asked({ attached: [ NOTE_FILE ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.upload(await screen.findByLabelText(/Attach a file/), pick());

      const upload = fetchMock.mock.calls.find(call => call[0] === `${PATH}.attachDocument.json`);
      expect(upload).toBeDefined();
      const init = upload![1]!;
      expect(init.method).toBe("POST");
      const body = init.body as FormData;
      expect(body.get("requirement")).toBe("doctorsNote");
      expect((body.get("file") as File).name).toBe("note.pdf");
      expect(init.headers).toBeUndefined();
      // From the form read after the upload
      expect(await screen.findByRole("link", { name: "note.pdf" })).toBeInTheDocument();
    });

    it("posts a new version as the same event, then reads the form again", async () => {
      const newer = { title: "note-v2.pdf", path: "/Submissions/x/d1/v2/file/uploadedFile" };
      const fetchMock = serving(asked({ attached: [ NOTE_FILE ] }), asked({ attached: [ newer ] }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.upload(await screen.findByLabelText(/Upload a new version/), pick("note-v2.pdf"));

      const upload = fetchMock.mock.calls.find(call => call[0] === `${PATH}.attachDocument.json`);
      expect(upload).toBeDefined();
      const body = upload![1]!.body as FormData;
      expect(body.get("requirement")).toBe("doctorsNote");
      expect((body.get("file") as File).name).toBe("note-v2.pdf");
      // From the form read after the upload
      expect(await screen.findByRole("link", { name: "note-v2.pdf" })).toBeInTheDocument();
    });

    it("does not offer a new version for a request that can no longer be changed", async () => {
      serving(asked({ attached: [ NOTE_FILE ] }, { editable: false }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByLabelText(/Upload a new version/)).toBeDisabled();
    });

    it("says why the engine refused a file, in the engine's own words", async () => {
      // The requirement takes any type, since `userEvent.upload` drops a file that `accept` leaves out,
      // as a real file dialog does
      stubFetch(({ method }) =>
        method === "POST"
          ? jsonResponse({ error: "A image/gif is not accepted here" }, 400)
          : jsonResponse(asked({ acceptedFileTypes: [] })));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.upload(await screen.findByLabelText(/Attach a file/), pick("scan.gif", "image/gif"));

      expect(await screen.findByText("A image/gif is not accepted here")).toBeInTheDocument();
    });

    it("describes a failure that carries no reason by its status", async () => {
      stubFetch(({ method }) =>
        method === "POST"
          ? new Response("<html>Bad gateway</html>", { status: 502 })
          : jsonResponse(asked()));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.upload(await screen.findByLabelText(/Attach a file/), pick());

      expect(await screen.findByText(/ran into a problem.*\(HTTP 502\)/)).toBeInTheDocument();
    });

    it("reports an upload that never reached the server", async () => {
      stubFetch(({ method }) =>
        method === "POST"
          ? Promise.reject("the network went away")
          : jsonResponse(asked()));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.upload(await screen.findByLabelText(/Attach a file/), pick());

      expect(await screen.findByText("Something went wrong: the network went away")).toBeInTheDocument();
    });

    it("lets a refusal be dismissed and the same file tried again", async () => {
      let refuse = true;
      stubFetch(({ method }) => {
        if (method === "POST") {
          const answer = refuse
            ? jsonResponse({ error: "The server was busy" }, 503)
            : jsonResponse({});
          refuse = false;
          return answer;
        }
        return jsonResponse(asked());
      });

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      const input = await screen.findByLabelText(/Attach a file/);
      await userEvent.upload(input, pick());
      await screen.findByText("The server was busy");
      // Cleared after each pick. The test environment fires the change whatever the value, so this is
      // asserted outright.
      expect(input).toHaveValue("");
      await userEvent.click(screen.getByRole("button", { name: /Close/ }));

      await userEvent.upload(input, pick());

      await waitFor(() => expect(screen.queryByText("The server was busy")).toBeNull());
    });

    it("has the browser warn before a page with an upload on its way is left", async () => {
      let land: () => void = () => undefined;
      stubFetch(({ method }) =>
        method === "POST"
          ? new Promise<Response>(resolve => {
            land = () => resolve(jsonResponse({}));
          })
          : jsonResponse(asked()));
      const leave = () => {
        const event = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      const input = await screen.findByLabelText(/Attach a file/);
      expect(leave()).toBe(false);

      await userEvent.upload(input, pick());
      expect(leave()).toBe(true);

      land();
      await waitFor(() => expect(leave()).toBe(false));
    });

    it("sends a file once the answer being saved has been stored", async () => {
      const posted: string[] = [];
      let store: () => void = () => undefined;
      stubFetch(({ url, method }) => {
        if (method !== "POST") {
          return jsonResponse(form({ requirements: [ details([ duration() ]), NOTE ] }));
        }
        posted.push(url);
        return url === `${PATH}.save.json`
          ? new Promise<Response>(resolve => {
            store = () => resolve(jsonResponse({}));
          })
          : jsonResponse({});
      });

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.type(await screen.findByLabelText(/several days/), "half day");
      await userEvent.tab();
      await userEvent.upload(screen.getByLabelText(/Attach a file/), pick());
      await settle();
      expect(posted).toEqual([ `${PATH}.save.json` ]);

      store();

      await waitFor(() => expect(posted).toEqual([ `${PATH}.save.json`, `${PATH}.attachDocument.json` ]));
    });

    it("does nothing when the file dialog was dismissed without a choice", async () => {
      const fetchMock = serving(asked());

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      // A dismissed dialog, which `userEvent.upload` cannot express, since it always gives a file
      fireEvent.change(await screen.findByLabelText(/Attach a file/), { target: { files: [] } });

      expect(fetchMock.mock.calls.some(call => call[0] === `${PATH}.attachDocument.json`)).toBe(false);
    });

    it("cannot be attached to once the request is no longer the submitter's to change", async () => {
      serving(asked({}, { editable: false }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByLabelText(/Attach a file/)).toBeDisabled();
    });
  });

  describe("a document the platform generates", () => {
    const LETTER: DocumentRequirement = {
      name: "decisionLetter",
      path: "/Schemas/timeOffRequest/v1/decisionLetter",
      type: DOCUMENT_REQUIREMENT_TYPE,
      label: "Decision letter",
      required: true,
      generated: true,
      acceptedFileTypes: [ DOCX ],
      attached: [],
    };

    const LETTER_FILE = {
      title: "Decision letter.pdf",
      path: "/Submissions/x/d1/v1/file/uploadedFile",
      docx: "/Submissions/x/d1/v1/file/generated.docx",
    };

    function asked(letter: Partial<DocumentRequirement> = {}, overrides: Partial<SubmissionForm> = {}) {
      return form({ requirements: [ { ...LETTER, ...letter } ], ...overrides });
    }

    it("says it is filled in on sending, and offers a preview or a version of one's own meanwhile", async () => {
      vi.stubGlobal("fetch", serving(asked()));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByRole("button", { name: /Preview "Decision letter"/ }))
        .toHaveTextContent("Preview from my answers");
      expect(screen.getByText(/when you send this request/)).toBeInTheDocument();
      // Only a hint for the file dialog: the server checks the requirement's types
      expect(screen.getByLabelText(/Upload your own version of "Decision letter"/)).toHaveAttribute("accept", DOCX);
    });

    it("opens what was generated to be read, and offers its .docx to be edited", async () => {
      vi.stubGlobal("fetch", serving(asked({ attached: [ LETTER_FILE ] })));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      const link = await screen.findByRole("link", { name: "Decision letter.pdf" });
      expect(link).toHaveAttribute("href", LETTER_FILE.path);
      expect(link).not.toHaveAttribute("download");
      const editable = screen.getByRole("link", { name: "Download to edit (.docx)" });
      expect(editable).toHaveAttribute("href", LETTER_FILE.docx);
      expect(editable).toHaveAttribute("download", "Decision letter.docx");
      expect(screen.getByRole("button", { name: /Preview "Decision letter"/ })).toHaveTextContent("Preview again");

      await userEvent.click(link);
      expect(screen.getByRole("dialog", { name: "Decision letter.pdf" })).toHaveTextContent(LETTER_FILE.path);
      await userEvent.click(screen.getByRole("button", { name: "Close the viewer" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("names a document with no file yet without linking it, and an unlabelled one by its name", async () => {
      vi.stubGlobal("fetch", serving(asked({ label: "", attached: [ LETTER_FILE, { title: "Draft.pdf" } ] })));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByText(/; Draft\.pdf/)).toBeInTheDocument();
      expect(screen.getAllByRole("link")).toHaveLength(2);
      expect(screen.getByRole("button", { name: /Preview "decisionLetter"/ })).toBeInTheDocument();
    });

    it("takes a version of the submitter's own in place of what was generated", async () => {
      const own = { title: "letter-edited.docx", path: "/Submissions/x/d1/v2/file/uploadedFile" };
      const fetchMock = serving(asked({ attached: [ LETTER_FILE ] }), asked({ attached: [ own ] }));
      vi.stubGlobal("fetch", fetchMock);

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.upload(await screen.findByLabelText(/Upload your own version/),
        new File([ "PK" ], "letter-edited.docx", { type: DOCX }));

      const upload = fetchMock.mock.calls.find(call => call[0] === `${PATH}.attachDocument.json`);
      expect(upload).toBeDefined();
      const body = upload![1]!.body as FormData;
      expect(body.get("requirement")).toBe("decisionLetter");
      expect((body.get("file") as File).name).toBe("letter-edited.docx");
      // What the server now says is attached: theirs, downloaded as it came, with nothing generated beside it
      const link = await screen.findByRole("link", { name: "letter-edited.docx" });
      expect(link).toHaveAttribute("download", "letter-edited.docx");
      expect(screen.getByText(/Your own version/)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /Download to edit/ })).toBeNull();
    });

    it("checks a version of the submitter's own before sending it, as any other upload", async () => {
      vi.mocked(validateUpload).mockResolvedValueOnce("letter.docx: this is not a Word document.");
      const fetchMock = serving(asked());

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      fireEvent.change(await screen.findByLabelText(/Upload your own version/),
        { target: { files: [ new File([ "not a zip" ], "letter.docx", { type: DOCX }) ] } });

      expect(await screen.findByText("letter.docx: this is not a Word document.")).toBeInTheDocument();
      expect(vi.mocked(validateUpload))
        .toHaveBeenCalledWith(expect.any(File), { accepted: [ DOCX ], timeoutMs: 30_000 });
      expect(fetchMock.mock.calls.some(call => call[0] === `${PATH}.attachDocument.json`)).toBe(false);
    });

    it("has the browser warn before a page with the submitter's own version on its way is left", async () => {
      let land: () => void = () => undefined;
      stubFetch(({ method }) =>
        method === "POST"
          ? new Promise<Response>(resolve => {
            land = () => resolve(jsonResponse({}));
          })
          : jsonResponse(asked()));
      const leave = () => {
        const event = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      const input = await screen.findByLabelText(/Upload your own version/);
      expect(leave()).toBe(false);

      await userEvent.upload(input, new File([ "PK" ], "letter-edited.docx", { type: DOCX }));
      expect(leave()).toBe(true);

      land();
      await waitFor(() => expect(leave()).toBe(false));
    });

    it("asks for a preview as an event on the submission, then reads the form again", async () => {
      const fetchMock = serving(asked(), asked({ attached: [ LETTER_FILE ] }));
      vi.stubGlobal("fetch", fetchMock);

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.click(await screen.findByRole("button", { name: /Preview "Decision letter"/ }));

      const request = fetchMock.mock.calls.find(call => call[0] === `${PATH}.generateDocument.json`);
      expect(request).toBeDefined();
      const init = request![1]!;
      expect(init.method).toBe("POST");
      expect((init.body as URLSearchParams).get("requirement")).toBe("decisionLetter");
      // What the server now says was generated, rather than what this page hoped, opened to be read
      expect(await screen.findByRole("link", { name: "Decision letter.pdf" })).toBeInTheDocument();
      expect(await screen.findByRole("dialog", { name: "Decision letter.pdf" })).toHaveTextContent(LETTER_FILE.path);
    });

    it("opens the version a preview adds, never the one it replaces", async () => {
      const again = { ...LETTER_FILE, path: "/Submissions/x/d1/v2/file/uploadedFile" };
      vi.stubGlobal("fetch", serving(asked({ attached: [ LETTER_FILE ] }), asked({ attached: [ again ] })));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.click(await screen.findByRole("button", { name: /Preview "Decision letter"/ }));

      expect(await screen.findByRole("dialog")).toHaveTextContent(again.path);
    });

    it("says why it could not be generated, in the engine's own words, and lets that be dismissed", async () => {
      vi.stubGlobal("fetch", vi.fn((url: string, options?: { method?: string }) => {
        if (options?.method === "POST") {
          // A failed step is a 500, which only passes through once the session is known to be live
          return Promise.resolve(
            jsonResponse({ error: "Decision letter could not be generated: 'decision' is undefined" }, 500));
        }
        return Promise.resolve(jsonResponse(url.includes("sessionInfo") ? { userID: "demo-requester" } : asked()));
      }));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.click(await screen.findByRole("button", { name: /Preview "Decision letter"/ }));

      expect(await screen.findByText(/'decision' is undefined/)).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: /Close/ }));
      expect(screen.queryByText(/'decision' is undefined/)).toBeNull();
    });

    it("falls back to the status when a refusal carries no reason", async () => {
      vi.stubGlobal("fetch", vi.fn((url: string, options?: { method?: string }) =>
        options?.method === "POST"
          ? Promise.resolve({
            ok: false, status: 502, url: "", json: () => Promise.reject(new Error("no body")),
          } as unknown as Response)
          : Promise.resolve(jsonResponse(asked()))));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);
      await userEvent.click(await screen.findByRole("button", { name: /Preview "Decision letter"/ }));

      expect(await screen.findByText(/HTTP 502/)).toBeInTheDocument();
    });

    it("can be neither previewed nor replaced once the request is no longer the submitter's to change", async () => {
      vi.stubGlobal("fetch", serving(asked({ attached: [ LETTER_FILE ] }, { editable: false })));

      render(<SubmissionEditor path={PATH} queue={aQueue()} />);

      expect(await screen.findByRole("button", { name: /Preview "Decision letter"/ })).toBeDisabled();
      expect(screen.getByLabelText(/Upload your own version/)).toBeDisabled();
    });
  });

  it("draws a section as its own block, with its questions inside", async () => {
    serving(form({
      requirements: [ details([ { name: "when", type: SECTION, label: "Dates",
        description: "When you are away", items: [ endDate() ] } ]) ],
    }));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText("Dates")).toBeInTheDocument();
    expect(screen.getByText("When you are away")).toBeInTheDocument();
    expect(screen.getByLabelText(/Which day are you back/)).toBeInTheDocument();
  });

  it("falls back on the name when a requirement or a section is unlabelled", async () => {
    // The server sends an unlabelled requirement or section with an empty label, not without one
    serving(form({
      requirements: [ details(
        [ { name: "when", type: SECTION, label: "", items: [ endDate() ] } ], { label: "" }) ],
    }));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText("details")).toBeInTheDocument();
    expect(screen.getByText("when")).toBeInTheDocument();
  });

  it("reports a save that failed without an Error to explain it", async () => {
    stubFetch(({ method }) => method === "POST"
      ? Promise.reject("the request went nowhere")
      : jsonResponse(form()));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "half day");
    await userEvent.tab();

    const failure = await screen.findByText("Not saved");
    fireEvent.mouseOver(failure);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("the request went nowhere");
  });

  it("says so when the request asks nothing", async () => {
    serving(form({ requirements: [] }));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText(/asks nothing yet/)).toBeInTheDocument();
  });

  it("reports a form that would not load", async () => {
    stubFetch(() => jsonResponse({}, 404));

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);

    expect(await screen.findByText(/could not be loaded \(404\)/)).toBeInTheDocument();
  });

  it("sends answers finished in quick succession one at a time, in order, each reporting its own result", async () => {
    const reason = {
      ...duration(), name: "reason", path: "details/reason", text: "Why do you need it?",
    };
    const saves: { question: string | undefined; respond: (response: Response) => void }[] = [];
    stubFetch(({ method, params }) => {
      if (method !== "POST") {
        return jsonResponse(form({ requirements: [ details([ duration(), reason ]) ] }));
      }
      return new Promise<Response>(respond => {
        saves.push({ question: params.keys().next().value, respond });
      });
    });

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "half day");
    await userEvent.type(screen.getByLabelText(/Why do you need it/), "a wedding");
    await userEvent.tab();

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]?.question).toBe("details/duration");
    saves[0]?.respond(jsonResponse({ error: "Somebody else changed this request" }, 409));

    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1]?.question).toBe("details/reason");
    saves[1]?.respond(jsonResponse({}));

    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getAllByText("Not saved")).toHaveLength(1);
  });

  it("keeps the newest answer when two are finished in quick succession", async () => {
    let resolveFirst: (value: Response) => void = () => {};
    const first = new Promise<Response>(resolve => {
      resolveFirst = resolve;
    });
    let reads = 0;
    stubFetch(({ method }) => {
      if (method === "POST") {
        return jsonResponse({});
      }
      reads += 1;
      // The first read after a save is held back until the second has already been applied
      return reads === 2 ? first : jsonResponse(form({ title: "Newest" }));
    });

    render(<SubmissionEditor path={PATH} queue={aQueue()} />);
    await userEvent.type(await screen.findByLabelText(/several days/), "half day");
    await userEvent.tab();
    await userEvent.type(screen.getByLabelText(/several days/), " really");
    await userEvent.tab();

    await waitFor(() => expect(screen.getByText("Newest")).toBeInTheDocument());
    resolveFirst(jsonResponse(form({ title: "Stale" })));

    await waitFor(() => expect(screen.queryByText("Stale")).not.toBeInTheDocument());
    expect(screen.getByText("Newest")).toBeInTheDocument();
  });
});
