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

import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFetch, type FetchRoute } from "@iap/frontend-commons/fetch.fixture";
import { usePageContext } from "@iap/frontend-commons/pageContext";
import { loadAnswerComponents } from "@iap/submissions/answers";
// Registers the text answer component, which a browser would fetch as an asset of its own
import "@iap/submissions/answers/TextAnswer";
import {
  DOCUMENT_REQUIREMENT_TYPE,
  FORM_REQUIREMENT_TYPE,
  type FormRequirement,
  QUESTION,
  type SubmissionForm,
} from "@iap/submissions/submissionForm";
import SubmissionView from "@iap/submissions/SubmissionView";
import { tagAware } from "@iap/tags/tagDefinitions.fixture";

import { approval } from "./approvals.fixture";
import { SEND, SEND_LABEL, waitingOn } from "./workflowTasks.fixture";
import { settle } from "./workQueue.fixture";

vi.mock("@iap/ui-extension/extensionManager", () => ({
  loadExtensions: vi.fn(() => Promise.resolve([])),
}));

// jsdom lays nothing out, and has no scrollIntoView, which keeps the part chosen in view in the contents
Element.prototype.scrollIntoView = vi.fn();

// The viewer draws PDFs, which a test has none of: it says which file it shows
vi.mock("@iap/documents-pdf-viewer/PdfViewer", () => ({
  default: ({ url }: { url: string }) => <p>{`Showing ${url}`}</p>,
}));

// A submission as returned by the `deep` serialization: children nested, references expanded
const DEEP_SUBMISSION = {
  "@path": "/Submissions/demo-1",
  "@name": "demo-1",
  "sling:resourceType": "sub/Submission",
  "title": "Test my drug",
  "tags": ["in-review"],
  "jcr:created": "2026-07-01T10:00:00.000-04:00",
  "jcr:createdBy": "admin",
  "jcr:lastModified": "2026-07-02T10:00:00.000-04:00",
  "schema": { "@path": "/Schemas/ClinicalTrial", "title": "Clinical trial" },
  "schemaVersion": {
    "@path": "/Schemas/ClinicalTrial/1.0",
    "@name": "1.0",
    "sling:resourceType": "sch/SchemaVersion",
    "version": "1.0",
    "BasicInformation": {
      "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation",
      "sling:resourceType": "sch/FormRequirement",
      "label": "Basic information",
      "description": "General information about the study",
      "StudyTitle": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/StudyTitle",
        "sling:resourceType": "sch/Question",
        "text": "What is the full title of the study?",
      },
      "Keywords": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Keywords",
        "sling:resourceType": "sch/Question",
        "text": "Which keywords describe the study?",
      },
      "Blinded": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Blinded",
        "sling:resourceType": "sch/Question",
        "text": "Is the study blinded?",
      },
      "Duration": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Duration",
        "sling:resourceType": "sch/Question",
        // No text: the question falls back to its node name
        "@name": "Duration",
      },
      "Consent": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Consent",
        "sling:resourceType": "sch/Question",
        "text": "Was consent obtained?",
      },
      "Guidance": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Guidance",
        // Not a question or section: skipped by the renderer
        "sling:resourceType": "sch/InformationBlock",
        "text": "Fill this form carefully",
      },
      "Contact": {
        "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Contact",
        "sling:resourceType": "sch/Section",
        "title": "Contact details",
        "Email": {
          "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Contact/Email",
          "sling:resourceType": "sch/Question",
          "text": "What is the contact email?",
        },
        "Address": {
          "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Contact/Address",
          // A nested section, with its own description, rendered at a deeper heading level
          "sling:resourceType": "sch/Section",
          "title": "Mailing address",
          "description": "Where to send paper mail",
        },
        "Fax": {
          "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Contact/Fax",
          // No title: the section falls back to its node name
          "sling:resourceType": "sch/Section",
          "@name": "Fax",
        },
      },
    },
    "Protocol": {
      "@path": "/Schemas/ClinicalTrial/1.0/Protocol",
      "sling:resourceType": "sch/DocumentRequirement",
      "label": "Study protocol",
    },
    "ExtraForm": {
      "@path": "/Schemas/ClinicalTrial/1.0/ExtraForm",
      // No label or description: the form's panel is headed by its node name, with no subtitle
      "sling:resourceType": "sch/FormRequirement",
      "@name": "ExtraForm",
    },
  },
  "a1": {
    "@path": "/Submissions/demo-1/a1",
    "sling:resourceType": "sub/Answer",
    "question": {
      "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/StudyTitle",
      "sling:resourceType": "sch/Question",
      "text": "What is the full title of the study?",
    },
    "value": "A wonder drug against everything",
  },
  "a2": {
    "@path": "/Submissions/demo-1/a2",
    "sling:resourceType": "sub/Answer",
    "question": { "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Keywords" },
    // A multi-valued answer, mixing in a non-string entry
    "value": ["pharmacology", true],
  },
  "a3": {
    "@path": "/Submissions/demo-1/a3",
    "sling:resourceType": "sub/Answer",
    "question": { "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Blinded" },
    "value": false,
  },
  "a4": {
    "@path": "/Submissions/demo-1/a4",
    "sling:resourceType": "sub/Answer",
    "question": { "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Duration" },
    "value": 36,
  },
  "a5": {
    "@path": "/Submissions/demo-1/a5",
    "sling:resourceType": "sub/Answer",
    "question": { "@path": "/Schemas/ClinicalTrial/1.0/BasicInformation/Consent" },
    // A nested node has no meaningful text form, so this reads as unanswered
    "value": { "jcr:primaryType": "nt:unstructured" },
  },
  "r1": {
    "@path": "/Submissions/demo-1/r1",
    "sling:resourceType": "sub/Review",
    "reviewer": "jdoe",
    "tags": ["changes-requested"],
    "c1": {
      "@path": "/Submissions/demo-1/r1/c1",
      "sling:resourceType": "sub/Comment",
      "author": "jdoe",
      "text": "Please clarify the dosage",
      "resolved": false,
      "reply1": {
        "@path": "/Submissions/demo-1/r1/c1/reply1",
        "sling:resourceType": "sub/Reply",
        "author": "admin",
        "text": "Clarified in the summary",
      },
    },
  },
  "r2": {
    "@path": "/Submissions/demo-1/r2",
    "sling:resourceType": "sub/Review",
    "reviewer": "asmith",
    "tags": ["approved"],
    // A review scoped to one requirement, with an already-settled comment
    "requirement": {
      "@path": "/Schemas/ClinicalTrial/1.0/Protocol",
      "label": "Study protocol",
    },
    "c1": {
      "@path": "/Submissions/demo-1/r2/c1",
      "sling:resourceType": "sub/Comment",
      "author": "asmith",
      "text": "Formatting fixed",
      "resolved": true,
    },
  },
};

// A submission with none of the optional parts, but with attached documents: no title, no
// creation info, and an unexpanded (not dereferenced) schema version reference
const BARE_SUBMISSION = {
  "@path": "/Submissions/demo-2",
  "@name": "demo-2",
  "sling:resourceType": "sub/Submission",
  "tags": ["draft"],
  "schemaVersion": "f8cfa08e-b315-4eed-9d38-af6473fcd48f",
  "aliases": ["demo2", "second-demo"],
  "d1": {
    "@path": "/Submissions/demo-2/d1",
    "@name": "d1",
    "sling:resourceType": "sub/Document",
    "title": "Protocol document",
    "description": "The full protocol",
    "fulfills": {
      "@path": "/Schemas/ClinicalTrial/1.0/Protocol",
      "label": "Study protocol",
    },
    "v1": version("/Submissions/demo-2/d1", "v1"),
    "v2": version("/Submissions/demo-2/d1", "v2"),
  },
  "d2": {
    "@path": "/Submissions/demo-2/d2",
    "@name": "d2",
    "sling:resourceType": "sub/Document",
    // No title, description, requirement or files: everything optional is missing
  },
};

// A document version as the deep serialization shows it, holding one upload.
function version(documentPath: string, name: string) {
  return {
    "@path": `${documentPath}/${name}`,
    "@name": name,
    "sling:resourceType": "sub/DocumentVersion",
    "file": {
      "@path": `${documentPath}/${name}/file`,
      "@name": "file",
      "sling:resourceType": "sub/File",
      "uploadedFile": {
        "@path": `${documentPath}/${name}/file/uploadedFile`,
        "@name": "uploadedFile",
        "jcr:primaryType": "nt:file",
        "jcr:mimeType": "application/pdf",
      },
    },
  };
}

// The form as the server would serve it, asking nothing. It is enough to tell the editor from the
// read-only page.
const EMPTY_FORM: SubmissionForm = {
  path: "/Submissions/demo-1",
  title: "Test my drug",
  editable: true,
  requirements: [],
};

// Answers the tag definitions, the submission's serializations and the form alike
const pageOf = (submission: unknown, form: unknown): FetchRoute => request => request.url.endsWith(".form.json")
  ? jsonResponse(form)
  : tagAware(submission)(request);

// Serves the page, so that a test can move between its two modes as a reader does
const bothModes = (submission: unknown = DEEP_SUBMISSION, form: SubmissionForm = EMPTY_FORM) =>
  stubFetch(pageOf(submission, form));

// What the app bar shows of the page: the submission's name, and its next step
function AppBar() {
  const context = usePageContext();
  return <header><span>{context?.short}</span><span>{context?.title}</span>{context?.tools}</header>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppBar />
      <SubmissionView />
    </MemoryRouter>,
    { wrapper: NoticeProvider }
  );
}

// The form a sent study is served once its team can no longer change it: a form and a document
const BASIC: FormRequirement = { name: "BasicInformation", path: "/Schemas/ClinicalTrial/1.0/BasicInformation",
  type: FORM_REQUIREMENT_TYPE, label: "Basic information", description: "General information about the study",
  items: [] };
const PROTOCOL = { name: "Protocol", path: "/Schemas/ClinicalTrial/1.0/Protocol", type: DOCUMENT_REQUIREMENT_TYPE,
  label: "Study protocol", required: true, acceptedFileTypes: [ "application/pdf" ], attached: [] };
const READ_ONLY: SubmissionForm = { ...EMPTY_FORM, editable: false, requirements: [ BASIC, PROTOCOL ] };

// The request once its team sent it
const SENT = { ...DEEP_SUBMISSION, submittedAt: "2026-07-02T10:00:00.000-04:00" };

describe("SubmissionView", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("names the submission in the app bar, and reads it with the deep serialization", async () => {
    const fetchMock = bothModes(DEEP_SUBMISSION, READ_ONLY);

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(call => call[0])).toContain("/Submissions/demo-1.deep.json");
  });

  it("lists its forms under the Submission form, then its documents, and reads its answers per the schema's structure", async () => {
    bothModes(DEEP_SUBMISSION, READ_ONLY);

    renderAt("/Submissions/demo-1");

    const contents = await screen.findByRole("list", { name: "Parts of the submission" });
    expect(within(contents).getAllByRole("button").map(entry => entry.textContent))
      .toEqual([ "Submission form", "Basic information", "Study protocol" ]);
    expect(screen.getByRole("heading", { name: "Basic information" })).toBeInTheDocument();
    expect(screen.getByText("Contact details")).toBeInTheDocument();
    expect(screen.getByText("A wonder drug against everything")).toBeInTheDocument();
    expect(screen.getByText("pharmacology, Yes")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
    expect(screen.getAllByText("Not answered yet").length).toBeGreaterThan(0);
  });

  it("shows the label of the option an answer picked, not its stored value", async () => {
    const submission = structuredClone(DEEP_SUBMISSION);
    Object.assign(submission.schemaVersion.BasicInformation.StudyTitle, {
      wonder: {
        "sling:resourceType": "sch/AnswerOption", value: "A wonder drug against everything", label: "The wonder drug",
      },
    });
    bothModes(submission, READ_ONLY);

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText("The wonder drug")).toBeInTheDocument();
    expect(screen.queryByText("A wonder drug against everything")).toBeNull();
  });

  it("shows a document part's newest file", async () => {
    bothModes(BARE_SUBMISSION, READ_ONLY);
    const user = userEvent.setup();
    renderAt("/Submissions/demo-2");

    await user.click(await screen.findByRole("button", { name: "Study protocol" }));

    expect(await screen.findByText("Showing /Submissions/demo-2/d1/v2/file/uploadedFile")).toBeInTheDocument();
  });

  it("edits a part in place while the study is its team's to change, and says what it still lacks", async () => {
    await loadAnswerComponents();
    const details: FormRequirement = { name: "details", path: "/Schemas/ClinicalTrial/1.0/details",
      type: FORM_REQUIREMENT_TYPE, label: "Request details", items: [ { name: "why", type: QUESTION,
        path: "details/why", text: "Why?", dataType: "text", minAnswers: 1, maxAnswers: 1, options: [], value: [] } ] };
    bothModes(DEEP_SUBMISSION, { ...EMPTY_FORM, requirements: [ details ] });

    renderAt("/Submissions/demo-1");

    expect(await screen.findByLabelText(/Why\?/)).toBeInTheDocument();
    // Said, not warned of, until the team has been there and left it lacking
    expect(screen.getByText("To answer")).toBeInTheDocument();
  });

  it("warns of what a part lacks once the team has been there and gone on", async () => {
    await loadAnswerComponents();
    const ask = (name: string, label: string): FormRequirement => ({ name, path: `/Schemas/ClinicalTrial/1.0/${name}`,
      type: FORM_REQUIREMENT_TYPE, label, items: [ { name: "why", type: QUESTION, path: `${name}/why`, text: "Why?",
        dataType: "text", minAnswers: 1, maxAnswers: 1, options: [], value: [] } ] });
    bothModes(DEEP_SUBMISSION, { ...EMPTY_FORM, requirements: [ ask("details", "Request details"),
      ask("more", "More details") ] });
    renderAt("/Submissions/demo-1");

    await userEvent.click(await screen.findByRole("button", { name: "Next, More details" }));

    expect(await screen.findByText("Still to answer")).toBeInTheDocument();
    expect(screen.getByText("To answer")).toBeInTheDocument();
  });

  it("reads a projection that lists no requirements as asking for nothing", async () => {
    bothModes(DEEP_SUBMISSION, { ...EMPTY_FORM, requirements: undefined } as unknown as SubmissionForm);

    renderAt("/Submissions/demo-1");

    expect(await screen.findByRole("list", { name: "Parts of the submission" })).toBeEmptyDOMElement();
  });

  it("says once that what was asked could not be read", async () => {
    stubFetch(request => (request.url.endsWith(".form.json") ? Promise.reject(new Error("no projection"))
      : tagAware(DEEP_SUBMISSION)(request)));

    renderAt("/Submissions/demo-1");

    expect(await screen.findAllByText("What this request asks for could not be read")).toHaveLength(1);
  });

  describe("its progress", () => {
    it("says where a sent request stands with each approval it needs", async () => {
      bothModes(SENT, { ...READ_ONLY, requirements: [ BASIC, approval() ] });

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("tab", { name: "Review status" })).toBeInTheDocument();
      expect(screen.getByText("Approval")).toBeInTheDocument();
      expect(screen.getByText("Not started yet")).toBeInTheDocument();
      expect(screen.getByRole("progressbar", { name: "Reviews complete" })).toBeInTheDocument();
    });

    it("leaves the progress out until the request is sent", async () => {
      bothModes(DEEP_SUBMISSION, { ...READ_ONLY, requirements: [ BASIC, approval() ] });

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Basic information" })).toBeInTheDocument();
      expect(screen.queryByRole("tab", { name: "Review status" })).toBeNull();
    });

    it("folds the AI notes and review status away, and brings the review status back", async () => {
      bothModes(SENT, { ...READ_ONLY, requirements: [ BASIC, approval() ] });
      const user = userEvent.setup();
      renderAt("/Submissions/demo-1");

      await user.click(await screen.findByRole("button", { name: "Hide the AI notes and review status" }));
      expect(screen.queryByRole("tab", { name: "Review status" })).toBeNull();
      await user.click(screen.getAllByRole("button", { name: "Show the review status" })[0]);

      expect(screen.getByRole("tab", { name: "Review status" })).toBeInTheDocument();
    });
  });

  describe("what the request is waiting for", () => {
    // The submission's own workflow, parked on a step with nothing to decide
    const WAITING = waitingOn("/Submissions/demo-1", { fillIn: SEND });

    // A request with a part that still lacks something
    const INCOMPLETE = { ...DEEP_SUBMISSION, aggregatedTags: [ "incomplete" ] };

    // A form asking one question, which is all that stands between the request and sending it
    const DETAILS: FormRequirement = {
      name: "details", path: "/Schemas/ClinicalTrial/1.0/details", type: FORM_REQUIREMENT_TYPE, label: "Request details",
      items: [ { name: "why", type: QUESTION, path: "details/why", text: "Why?", dataType: "text",
        minAnswers: 1, maxAnswers: 1, options: [], value: [] } ],
    };
    const ONE_QUESTION: SubmissionForm = {
      path: "/Submissions/demo-1", title: "Test my drug", editable: true, requirements: [ DETAILS ],
    };

    // What the page reads: the submission's serializations, the form, the tag definitions, and the
    // workflow, parked on the step until it is completed. `submission` says what the request reads as at
    // each moment. A save is answered once `save` settles, and then calls `onSaved`. Completing the step
    // is answered once `completion` settles.
    function withATaskWaiting({ completion = Promise.resolve(), save = Promise.resolve(), onSaved, submission, form }: {
      completion?: Promise<void>;
      save?: Promise<void>;
      onSaved?: () => void;
      submission?: () => unknown;
      form?: SubmissionForm;
    } = {}) {
      let done = false;
      return stubFetch(request => {
        if (request.url.endsWith(".complete.json")) {
          done = true;
          return completion.then(() => jsonResponse({}));
        }
        if (request.url.endsWith(".save.json")) {
          return save.then(() => {
            onSaved?.();
            return jsonResponse({});
          });
        }
        if (request.url.includes("wf:instances")) {
          return jsonResponse(done ? {} : WAITING);
        }
        return pageOf(submission?.() ?? DEEP_SUBMISSION, form ?? EMPTY_FORM)(request);
      });
    }

    const completed = (fetchMock: ReturnType<typeof withATaskWaiting>) =>
      fetchMock.mock.calls.filter(([ url ]) => url.endsWith(".complete.json"));

    // A request that lacks its one answer until the save of that answer is answered
    function completedBy(save: Promise<void>) {
      let stored = false;
      return withATaskWaiting({
        form: ONE_QUESTION,
        save,
        onSaved: () => {
          stored = true;
        },
        submission: () => (stored ? DEEP_SUBMISSION : INCOMPLETE),
      });
    }

    it("says what the request is still missing beside the step", async () => {
      withATaskWaiting({ submission: () => INCOMPLETE });

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("Answer everything this request asks for first.")).toBeInTheDocument();
    });

    it("refuses the step while the request is still missing something", async () => {
      const fetchMock = withATaskWaiting({ submission: () => INCOMPLETE });

      renderAt("/Submissions/demo-1");
      await userEvent.click(await screen.findByRole("button", { name: SEND_LABEL }));

      expect(await screen.findByText(`${SEND_LABEL} did not go through`)).toBeInTheDocument();
      expect(completed(fetchMock)).toHaveLength(0);
    });

    it("sends the request once its last answer is saved, even when Send is what saves it", async () => {
      await loadAnswerComponents();
      const save = Promise.withResolvers<undefined>();
      const fetchMock = completedBy(save.promise);

      renderAt("/Submissions/demo-1.edit");
      await userEvent.type(await screen.findByLabelText(/Why\?/), "because");
      // Not leaving the field first: the click on Send is what finishes the answer
      await userEvent.click(screen.getByRole("button", { name: SEND_LABEL }));
      expect(completed(fetchMock)).toHaveLength(0);
      save.resolve(undefined);

      await waitFor(() => expect(completed(fetchMock)).toHaveLength(1));
    });

    it("sends an answer given while the step is on its way once the step is answered", async () => {
      await loadAnswerComponents();
      const completion = Promise.withResolvers<undefined>();
      const fetchMock = withATaskWaiting({ form: ONE_QUESTION, completion: completion.promise });
      const saved = () => fetchMock.mock.calls.filter(([ url ]) => url.endsWith(".save.json"));

      renderAt("/Submissions/demo-1.edit");
      const field = await screen.findByLabelText(/Why\?/);
      await userEvent.click(screen.getByRole("button", { name: SEND_LABEL }));
      await waitFor(() => expect(completed(fetchMock)).toHaveLength(1));
      await userEvent.type(field, "because");
      await userEvent.tab();
      await settle();
      expect(saved()).toHaveLength(0);

      await act(async () => {
        completion.resolve(undefined);
        await completion.promise;
      });
      await waitFor(() => expect(saved()).toHaveLength(1));
    });

    it("stops saying what is missing once the editor completes the request", async () => {
      await loadAnswerComponents();
      completedBy(Promise.resolve());

      renderAt("/Submissions/demo-1.edit");
      expect(await screen.findByText("Answer everything this request asks for first.")).toBeInTheDocument();
      await userEvent.type(await screen.findByLabelText(/Why\?/), "because");
      await userEvent.tab();

      await waitFor(() => expect(screen.queryByText("Answer everything this request asks for first.")).toBeNull());
    });

    it("offers the waiting step while filling the request in, not only while reading it", async () => {
      withATaskWaiting();

      renderAt("/Submissions/demo-1.edit");

      expect(await screen.findByRole("button", { name: SEND_LABEL })).toBeInTheDocument();
    });

    it("reads what the request is asked for again once the step is done", async () => {
      const fetchMock = withATaskWaiting();
      const projections = () => fetchMock.mock.calls.filter(([ url ]) => url.endsWith(".form.json"));

      renderAt("/Submissions/demo-1");
      await userEvent.click(await screen.findByRole("button", { name: SEND_LABEL }));

      await waitFor(() => expect(projections()).toHaveLength(2));
    });

    it("reads the request again once the step is done, and offers it no more", async () => {
      withATaskWaiting();
      const user = userEvent.setup();
      renderAt("/Submissions/demo-1");

      await user.click(await screen.findByRole("button", { name: SEND_LABEL }));

      await waitFor(() => expect(screen.queryByRole("button", { name: SEND_LABEL })).toBeNull());
      expect(screen.getByText("Test my drug")).toBeInTheDocument();
    });
  });

  it("says so when a submission cannot be loaded", async () => {
    stubFetch(() => new Response(null, { status: 403 }));

    renderAt("/Submissions/secret");

    expect(await screen.findByText(/You do not have permission to do this/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the dashboard/ })).toBeInTheDocument();
  });
});
