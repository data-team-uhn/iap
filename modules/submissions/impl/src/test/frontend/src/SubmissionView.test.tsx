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

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFetch, type FetchRoute } from "@iap/frontend-commons/fetch.fixture";
import { LocationProbe, probedPath } from "@iap/frontend-commons/location.fixture";
import { loadAnswerComponents } from "@iap/submissions/answers";
// Registers the text answer component, which a browser would fetch as an asset of its own
import "@iap/submissions/answers/TextAnswer";
import {
  FORM_REQUIREMENT_TYPE,
  type FormRequirement,
  QUESTION,
  type SubmissionForm,
} from "@iap/submissions/submissionForm";
import SubmissionView from "@iap/submissions/SubmissionView";
import { tagAware } from "@iap/tags/tagDefinitions.fixture";

import { NEEDS_APPROVAL, approval } from "./approvals.fixture";
import { SEND, SEND_LABEL, waitingOn } from "./workflowTasks.fixture";
import { settle } from "./workQueue.fixture";

vi.mock("@iap/ui-extension/extensionManager", () => ({
  loadExtensions: vi.fn(() => Promise.resolve([])),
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

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SubmissionView />
    </MemoryRouter>,
    { wrapper: NoticeProvider }
  );
}

describe("SubmissionView", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the label of the option an answer picked, not its stored value", async () => {
    const submission = structuredClone(DEEP_SUBMISSION);
    Object.assign(submission.schemaVersion.BasicInformation.StudyTitle, {
      wonder: {
        "sling:resourceType": "sch/AnswerOption", value: "A wonder drug against everything", label: "The wonder drug",
      },
    });
    bothModes(submission);

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText("The wonder drug")).toBeInTheDocument();
    expect(screen.queryByText("A wonder drug against everything")).toBeNull();
  });

  it("displays the submission's answers, per the schema's structure, and its reviews", async () => {
    const fetchMock = bothModes(DEEP_SUBMISSION);

    renderAt("/Submissions/demo-1");

    // Header: title, the lifecycle tag chip, schema, creator
    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    expect(await screen.findByText("In review")).toBeInTheDocument();
    expect(screen.getByText(/Clinical trial 1.0/)).toBeInTheDocument();
    expect(screen.getByText(/by admin/)).toBeInTheDocument();

    // The submission was read with the deep serialization. It need not be the first request: the header
    // also asks what the request is waiting for, and a child's effect runs first.
    expect(fetchMock.mock.calls.map(call => call[0])).toContain("/Submissions/demo-1.deep.json");

    // The form requirement, its section, and its questions, with and without answers
    expect(screen.getByText("Basic information")).toBeInTheDocument();
    expect(screen.getByText("Contact details")).toBeInTheDocument();
    expect(screen.getByText("What is the full title of the study?")).toBeInTheDocument();
    expect(screen.getByText("A wonder drug against everything")).toBeInTheDocument();
    expect(screen.getByText("What is the contact email?")).toBeInTheDocument();
    expect(screen.getAllByText("Not answered yet").length).toBeGreaterThan(0);

    // Answer values are written out by type: several values joined, booleans as words, numbers as
    // text, and a nested node as no answer
    expect(screen.getByText("pharmacology, Yes")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
    expect(screen.getByText("36")).toBeInTheDocument();
    expect(screen.getAllByText("Not answered yet").length).toBe(2);

    // Four fallbacks at once. A question with no text takes its node name, and a child that is
    // neither a question nor a section is skipped. A nested section shows its description a level
    // deeper. Untitled sections and forms take their node names.
    expect(screen.getByText("Duration")).toBeInTheDocument();
    expect(screen.queryByText("Fill this form carefully")).toBeNull();
    expect(screen.getByText("Mailing address")).toBeInTheDocument();
    expect(screen.getByText("Where to send paper mail")).toBeInTheDocument();
    expect(screen.getByText("Fax")).toBeInTheDocument();
    expect(screen.getByText("ExtraForm")).toBeInTheDocument();

    // The documents come from the form, which asks for none here
    expect(screen.getByText("This request asks for no documents")).toBeInTheDocument();

    // The review with its threaded comment ("jdoe" appears as reviewer and as comment author);
    // its state is a review-category tag chip
    expect(screen.getAllByText("jdoe").length).toBeGreaterThan(0);
    expect(await screen.findByText("Changes requested")).toBeInTheDocument();
    expect(await screen.findByText("Approved")).toBeInTheDocument();
    expect(screen.getByText(/Please clarify the dosage/)).toBeInTheDocument();
    expect(screen.getByText(/Clarified in the summary/)).toBeInTheDocument();

    // The second review is scoped to a requirement, and its comment is marked resolved
    expect(screen.getByText("on Study protocol")).toBeInTheDocument();
    expect(screen.getByText(/Formatting fixed/)).toBeInTheDocument();
    expect(screen.getByText(/✓/)).toBeInTheDocument();
  });

  it("credits whoever raised the submission, not the engine that wrote it", async () => {
    bothModes({ ...DEEP_SUBMISSION,
      "jcr:createdBy": "workflows", "createdBy": "demo-requester" });

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText(/by demo-requester/)).toBeInTheDocument();
  });

  it("falls back on who wrote it when nothing recorded who it was for", async () => {
    bothModes({ ...DEEP_SUBMISSION,
      "jcr:createdBy": "sling-jcr-content-loader" });

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText(/by sling-jcr-content-loader/)).toBeInTheDocument();
  });

  it("displays attached documents with download links, and minimal submissions without extras", async () => {
    bothModes(BARE_SUBMISSION);

    renderAt("/Submissions/demo-2");

    // No title: the header falls back to the node name; no creation info line
    expect(await screen.findByRole("heading", { name: "demo-2" })).toBeInTheDocument();
    expect(screen.queryByText(/Created/)).toBeNull();
    expect(screen.queryByText(/Last modified/)).toBeNull();

    // The document with its title, requirement and description, and a link to its newest file, saved
    // under the title
    expect(await screen.findByText(/— fulfills "Study protocol"/)).toBeInTheDocument();
    expect(screen.getByText("The full protocol")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Protocol document" });
    expect(link).toHaveAttribute("href", "/Submissions/demo-2/d1/v2/file/uploadedFile");
    expect(link).toHaveAttribute("download", "Protocol document");
    expect(screen.getAllByRole("link", { name: "Protocol document" })).toHaveLength(1);

    // The bare document falls back to its node name; the schema reference is not expanded, so
    // there are no forms; no reviews yet either
    expect(screen.getByText("d2")).toBeInTheDocument();
    expect(screen.getByText("No reviews yet")).toBeInTheDocument();
  });

  it("reports a fetch failure through its error message", async () => {
    stubFetch(() => Promise.reject(new Error("network down")));

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText(/network down/)).toBeInTheDocument();
  });

  it("stringifies non-Error fetch rejections", async () => {
    stubFetch(() => Promise.reject("catastrophe"));

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText(/catastrophe/)).toBeInTheDocument();
  });

  it("ignores responses that arrive after the view is gone", async () => {
    const settlers: { resolve: (response: Response) => void; reject: (reason: unknown) => void }[] = [];
    stubFetch(() => new Promise<Response>((resolve, reject) => {
      settlers.push({ resolve, reject });
    }));

    // A response landing after unmount must not update state
    const first = renderAt("/Submissions/demo-1");
    first.unmount();
    settlers[0].resolve(jsonResponse(DEEP_SUBMISSION));
    await act(() => Promise.resolve());

    // Same for a failure landing after unmount
    const second = renderAt("/Submissions/demo-1");
    second.unmount();
    settlers[1].reject(new Error("too late"));
    await act(() => Promise.resolve());

    expect(screen.queryByText("too late")).toBeNull();
  });

  it("reports an empty response as an undisplayable submission", async () => {
    stubFetch(() => jsonResponse(null));

    renderAt("/Submissions/demo-1");

    expect(await screen.findByText("This submission cannot be displayed")).toBeInTheDocument();
  });

  it("tolerates a .html suffix in the page URL", async () => {
    const fetchMock = stubFetch(() => jsonResponse(DEEP_SUBMISSION));

    renderAt("/Submissions/demo-1.html");

    expect(await screen.findByText("Test my drug")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(call => call[0])).toContain("/Submissions/demo-1.deep.json");
  });

  it("goes to the dashboard from the folder of all submissions", async () => {
    stubFetch(tagAware({ "@path": "/Submissions", "sling:resourceType": "sub/SubmissionsHomepage" }));

    render(
      <MemoryRouter initialEntries={["/Submissions"]}>
        <SubmissionView />
        <LocationProbe />
      </MemoryRouter>,
      { wrapper: NoticeProvider }
    );

    await waitFor(() => expect(probedPath()).toBe("/"));
  });

  it("reports inaccessible submissions", async () => {
    stubFetch(() => new Response(null, { status: 404 }));

    renderAt("/Submissions/nonexistent");

    // The shared wording for a status
    expect(await screen.findByText(/It could not be found on the server/)).toBeInTheDocument();
  });

  describe("the documents and approvals sections", () => {
    const PROTOCOL = {
      name: "Protocol",
      path: "/Schemas/ClinicalTrial/1.0/Protocol",
      type: "sch/DocumentRequirement",
      label: "Study protocol",
      description: "The full protocol, signed",
      required: true,
      acceptedFileTypes: ["application/pdf"],
      attached: [],
    };

    const serving = (form: unknown, submission: unknown = DEEP_SUBMISSION) => stubFetch(pageOf(submission, form));

    function projection(requirements: unknown[] = [PROTOCOL]) {
      return { ...EMPTY_FORM, requirements };
    }

    function attachment(title: string, extra: Record<string, unknown> = {}) {
      return {
        "@path": "/Submissions/demo-1/d1",
        "@name": "d1",
        "sling:resourceType": "sub/Document",
        "title": title,
        "fulfills": { "@path": "/Schemas/ClinicalTrial/1.0/Protocol", "@name": "Protocol" },
        ...extra,
      };
    }

    it("lists what the request is being asked for, and says nothing answers it yet", async () => {
      serving(projection());

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Study protocol" })).toBeInTheDocument();
      expect(screen.getByText("The full protocol, signed")).toBeInTheDocument();
      expect(screen.getByText("Nothing attached yet")).toBeInTheDocument();
    });

    it("says when a document nobody has attached was optional", async () => {
      serving(projection([{ ...PROTOCOL, required: false }]));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("Nothing attached yet — optional")).toBeInTheDocument();
    });

    it("never offers to attach one, whoever is reading", async () => {
      serving(projection());

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Study protocol" })).toBeInTheDocument();
      expect(screen.queryByLabelText(/Attach a file/)).toBeNull();
    });

    it("names a requirement by its node name when it carries no label", async () => {
      serving(projection([{ ...PROTOCOL, label: "" }]));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Protocol" })).toBeInTheDocument();
    });

    it("shows a requirement that says nothing beyond its name", async () => {
      serving(projection([{ ...PROTOCOL, description: undefined }]));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Study protocol" })).toBeInTheDocument();
      expect(screen.queryByText("The full protocol, signed")).toBeNull();
    });

    it("groups an attached document under the requirement it answers", async () => {
      const answered = {
        ...DEEP_SUBMISSION,
        d1: attachment("protocol.pdf", { v1: version("/Submissions/demo-1/d1", "v1") }),
      };
      serving(projection(), answered);

      renderAt("/Submissions/demo-1");

      // The requirement first: the documents come from the submission and the requirements from the
      // form, so the grouping is settled only once both have arrived
      expect(await screen.findByRole("heading", { name: "Study protocol" })).toBeInTheDocument();
      expect(await screen.findByRole("link", { name: "protocol.pdf" })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText("Nothing attached yet")).toBeNull());
      // Under its requirement, the document does not name the requirement again
      expect(screen.queryByText(/fulfills/)).toBeNull();
    });

    it("does not group a document under a requirement that only shares its name", async () => {
      // The same name in another schema version is a different requirement
      const elsewhere = attachment("old.pdf", {
        fulfills: { "@path": "/Schemas/ClinicalTrial/0.9/Protocol", "@name": "Protocol" },
      });
      serving(projection(), { ...DEEP_SUBMISSION, d1: elsewhere });

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("old.pdf")).toBeInTheDocument();
      expect(screen.getByText("Nothing attached yet")).toBeInTheDocument();
    });

    it("still shows a document whose requirement no longer applies", async () => {
      // A condition held when the file was attached, and no longer does, so the form leaves the
      // requirement out
      serving(projection([]), { ...DEEP_SUBMISSION, d1: attachment("note.pdf") });

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("note.pdf")).toBeInTheDocument();
    });

    it("says so when a request asks for no documents and holds none", async () => {
      serving(projection([]));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("This request asks for no documents")).toBeInTheDocument();
    });

    // Answers the submission, and the form however `projectionAnswer` says
    function withAProjection(
      projectionAnswer: () => Response | Promise<Response>, submission: unknown = DEEP_SUBMISSION) {
      return stubFetch(request => request.url.endsWith(".form.json") ? projectionAnswer() : undefined,
        tagAware(submission));
    }

    it("says once that what was asked could not be read, rather than that nothing was", async () => {
      withAProjection(() => Promise.reject(new Error("no projection")),
        { ...DEEP_SUBMISSION, d1: attachment("note.pdf") });

      renderAt("/Submissions/demo-1");

      expect(await screen.findAllByText("What this request asks for could not be read")).toHaveLength(1);
      expect(screen.getByText("note.pdf")).toBeInTheDocument();
      expect(screen.queryByText("This request asks for no documents")).toBeNull();
    });

    it("leaves the approvals out when what was asked could not be read", async () => {
      withAProjection(() => Promise.reject(new Error("no projection")));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("No documents attached")).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Approvals" })).toBeNull();
    });

    it("reads what was asked again when told to retry", async () => {
      let attempts = 0;
      withAProjection(() => {
        attempts += 1;
        return attempts === 1 ? Promise.reject(new Error("no projection")) : jsonResponse(projection([ approval() ]));
      });

      renderAt("/Submissions/demo-1");
      await userEvent.click(await screen.findByRole("button", { name: "Retry" }));

      expect(await screen.findByText(NEEDS_APPROVAL)).toBeInTheDocument();
      expect(screen.queryByText("What this request asks for could not be read")).toBeNull();
    });

    it("says nothing about the documents asked for while the projection is on its way", async () => {
      withAProjection(() => new Promise<Response>(() => undefined));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("progressbar", { name: "Loading the documents" })).toBeInTheDocument();
      expect(screen.queryByText("This request asks for no documents")).toBeNull();
    });

    it("says nothing about the approvals needed while the projection is on its way", async () => {
      withAProjection(() => new Promise<Response>(() => undefined));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("progressbar", { name: "Loading the approvals" })).toBeInTheDocument();
      expect(screen.queryByText("This request needs no approvals")).toBeNull();
    });

    it("says which approvals the request needs, and where each stands", async () => {
      serving(projection([ approval() ]));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Approval" })).toBeInTheDocument();
      expect(screen.getByText(NEEDS_APPROVAL)).toBeInTheDocument();
    });

    it("reads a projection that lists no requirements as asking for nothing", async () => {
      serving({ ...EMPTY_FORM, requirements: undefined });

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("This request needs no approvals")).toBeInTheDocument();
      expect(screen.getByText("This request asks for no documents")).toBeInTheDocument();
    });

    it("says so when the request needs no approval at all", async () => {
      serving(projection());

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("This request needs no approvals")).toBeInTheDocument();
    });

    it("reads what the request is asked for once, for both sections", async () => {
      const fetchMock = serving(projection([ PROTOCOL, approval() ]));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("heading", { name: "Approval" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Study protocol" })).toBeInTheDocument();
      expect(fetchMock.mock.calls.filter(([ url ]) => url.endsWith(".form.json"))).toHaveLength(1);
    });
  });

  describe("what the request is waiting for", () => {
    // The submission's own workflow, parked on a step with nothing to decide
    const WAITING = waitingOn("/Submissions/demo-1", { fillIn: SEND });

    // A request with a part that still lacks something
    const INCOMPLETE = { ...DEEP_SUBMISSION, aggregatedTags: [ "incomplete" ] };

    // A request whose document is being read for answers
    const READING = { ...DEEP_SUBMISSION, extractionStatus: "running" };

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
    // each moment, and a read of the whole of it waits for `deepRead`. A save is answered once `save`
    // settles, and then calls `onSaved`. Completing the step is answered once `completion` settles, and a
    // stop by `stop`.
    function withATaskWaiting({
      completion = Promise.resolve(),
      save = Promise.resolve(),
      stop = () => jsonResponse({}),
      deepRead = () => Promise.resolve(),
      onSaved,
      submission,
      form,
    }: {
      completion?: Promise<void>;
      save?: Promise<void>;
      stop?: () => Response | Promise<Response>;
      deepRead?: () => Promise<void>;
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
        if (request.url.endsWith(".stopProcessing.json")) {
          return stop();
        }
        if (request.url.includes("wf:instances")) {
          return jsonResponse(done ? {} : WAITING);
        }
        const answer = () => pageOf(submission?.() ?? DEEP_SUBMISSION, form ?? EMPTY_FORM)(request)
          ?? jsonResponse({}, 404);
        return request.url.endsWith(".deep.json") ? deepRead().then(answer) : answer();
      });
    }

    const completed = (fetchMock: ReturnType<typeof withATaskWaiting>) =>
      fetchMock.mock.calls.filter(([ url ]) => url.endsWith(".complete.json"));

    const stopped = (fetchMock: ReturnType<typeof withATaskWaiting>) =>
      fetchMock.mock.calls.filter(([ url ]) => url.endsWith(".stopProcessing.json"));

    // How many times the page read the submission through the given selectors, such as `deep`
    const countReads = (fetchMock: ReturnType<typeof withATaskWaiting>, selectors: string) =>
      fetchMock.mock.calls.filter(([ url ]) => url === `/Submissions/demo-1.${selectors}.json`).length;

    // The page checks again this long after each check while a document is read
    const RECHECK_MILLISECONDS = 3000;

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

    it("holds the step back while the document is being read", async () => {
      vi.stubGlobal("fetch", withATaskWaiting({ submission: () => READING }));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("Wait until the document has been read.")).toBeInTheDocument();
      expect(await screen.findByRole("button", { name: SEND_LABEL })).toBeDisabled();
    });

    // While a document is read, Stop is the one control left on
    it("offers Stop only while a document is being read, and turns everything else off then", async () => {
      vi.stubGlobal("fetch", withATaskWaiting({ submission: () => READING }));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("button", { name: "Stop reading" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "View" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
      expect(await screen.findByRole("button", { name: SEND_LABEL })).toBeDisabled();
    });

    it("keeps Stop off when nothing is being read", async () => {
      vi.stubGlobal("fetch", withATaskWaiting());

      renderAt("/Submissions/demo-1");

      expect(await screen.findByRole("button", { name: SEND_LABEL })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Stop reading" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Edit" })).toBeEnabled();
    });

    it("stops the reading, then turns the rest back on", async () => {
      let reading = true;
      const fetchMock = withATaskWaiting({
        submission: () => (reading ? READING : DEEP_SUBMISSION),
        stop: () => {
          reading = false;
          return jsonResponse({});
        },
      });
      vi.stubGlobal("fetch", fetchMock);

      renderAt("/Submissions/demo-1");
      await userEvent.click(await screen.findByRole("button", { name: "Stop reading" }));

      expect(stopped(fetchMock)).toHaveLength(1);
      await waitFor(() => expect(screen.getByRole("button", { name: "Stop reading" })).toBeDisabled());
      expect(screen.getByRole("button", { name: "Edit" })).toBeEnabled();
    });

    it("says why a stop was refused", async () => {
      vi.stubGlobal("fetch", withATaskWaiting({
        submission: () => READING,
        stop: () => Promise.resolve({ ok: false, status: 403, url: "/Submissions/demo-1.stopProcessing.json",
          json: () => Promise.resolve({ error: "Only the submitter may stop the reading" }) } as unknown as Response),
      }));

      renderAt("/Submissions/demo-1");
      await userEvent.click(await screen.findByRole("button", { name: "Stop reading" }));

      expect(await screen.findByText("Only the submitter may stop the reading")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Stop reading" })).toBeEnabled();
    });

    it("says where reading the document got to, in both modes", async () => {
      const read = { ...DEEP_SUBMISSION, extractionStatus: "done" };
      const form = { ...ONE_QUESTION, readsDocuments: true,
        extraction: { status: "done" as const, message: "Some questions could not be read" } };
      vi.stubGlobal("fetch", withATaskWaiting({ submission: () => read, form }));

      renderAt("/Submissions/demo-1");

      expect(await screen.findByText("Some questions could not be read")).toBeInTheDocument();
    });

    it("moves the progress bar on when a job takes the reading", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let taken = false;
      const form = { ...ONE_QUESTION, readsDocuments: true,
        extraction: { status: "running" as const, parsed: false, reading: false, step: "checks" as const } };
      vi.stubGlobal("fetch", withATaskWaiting(
        { form, submission: () => (taken ? { ...READING, extractionReadingClaimedBy: "job-1" } : READING) }));

      renderAt("/Submissions/demo-1.edit");
      expect(await screen.findByText(/^Step 1 of 3/)).toBeInTheDocument();
      taken = true;
      await act(() => vi.advanceTimersByTimeAsync(RECHECK_MILLISECONDS));

      expect(await screen.findByText(/^Step 2 of 3/)).toBeInTheDocument();
    });

    // On the check step, which would say the documents are being checked if the bar did not say otherwise
    it("says beside the buttons what the progress bar shows the reading is at", async () => {
      const form = { ...ONE_QUESTION, readsDocuments: true,
        extraction: { status: "running" as const, parsed: true, reading: true, step: "answers" as const } };
      vi.stubGlobal("fetch", withATaskWaiting({ form, submission: () => READING }));

      renderAt("/Submissions/demo-1.edit");

      expect(await screen.findByText("Wait until the answers have been extracted and their citations checked.")).toBeInTheDocument();
      expect(screen.getByText(/^Step 3 of 3/)).toBeInTheDocument();
    });

    // The reading adds suggestions to the questions, so an answer saved meanwhile could clash with it
    it("hides the questions until the document has been read, then shows what it filled in", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await loadAnswerComponents();
      let reading = true;
      vi.stubGlobal("fetch", withATaskWaiting(
        { form: ONE_QUESTION, submission: () => (reading ? READING : DEEP_SUBMISSION) }));

      renderAt("/Submissions/demo-1.edit");
      // Once the form has loaded, so that the questions are not just still on their way
      expect(await screen.findByRole("heading", { name: ONE_QUESTION.title })).toBeInTheDocument();
      expect(screen.queryByText("Request details")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Why\?/)).toBeNull();
      reading = false;
      await act(() => vi.advanceTimersByTimeAsync(RECHECK_MILLISECONDS));

      expect(await screen.findByLabelText(/Why\?/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: SEND_LABEL })).toBeEnabled();
    });

    it("never shows the questions between Next and the reading it starts", async () => {
      await loadAnswerComponents();
      const slowRead = Promise.withResolvers<undefined>();
      const isSent = () => fetchMock.mock.calls.some(([ url ]) => url.endsWith(".runMainExtraction.json"));
      const fetchMock = withATaskWaiting({
        form: { ...ONE_QUESTION, readsDocuments: true, extraction: { status: "done" } },
        submission: () => (isSent() ? READING : DEEP_SUBMISSION),
        // The whole submission is still on its way when the next step shows
        deepRead: () => (isSent() ? slowRead.promise : Promise.resolve()),
      });
      vi.stubGlobal("fetch", fetchMock);
      let flashed = false;
      const watcher = new MutationObserver(() => {
        flashed ||= screen.queryByText("Request details") !== null;
      });

      renderAt("/Submissions/demo-1.edit");
      const next = await screen.findByRole("button", { name: "Next" });
      watcher.observe(document.body, { childList: true, subtree: true });
      await userEvent.click(next);

      await waitFor(() => expect(screen.getByRole("button", { name: "Stop reading" })).toBeEnabled());
      await waitFor(() => expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument());
      await settle();
      watcher.disconnect();
      expect(flashed).toBe(false);
      expect(screen.getByText("Wait until the answers have been extracted and their citations checked.")).toBeInTheDocument();
    });

    it("goes on to the next step when it cannot tell whether a reading started", async () => {
      await loadAnswerComponents();
      const form = { ...ONE_QUESTION, readsDocuments: true, extraction: { status: "done" as const } };
      stubFetch(request => (request.url.endsWith(".0.json") ? jsonResponse({}, 503) : undefined),
        pageOf(DEEP_SUBMISSION, form));

      renderAt("/Submissions/demo-1.edit");
      await userEvent.click(await screen.findByRole("button", { name: "Next" }));

      expect(await screen.findByLabelText(/Why\?/)).toBeInTheDocument();
    });

    // The whole submission, with its schema, is too heavy to read every few seconds
    it("checks only the submission's own node while the document is read", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const fetchMock = withATaskWaiting({ submission: () => READING });
      vi.stubGlobal("fetch", fetchMock);

      renderAt("/Submissions/demo-1");
      await waitFor(() => expect(screen.getByRole("button", { name: "Stop reading" })).toBeEnabled());
      const deepReads = countReads(fetchMock, "deep");
      const checks = countReads(fetchMock, "0");
      await act(() => vi.advanceTimersByTimeAsync(RECHECK_MILLISECONDS));
      await act(() => vi.advanceTimersByTimeAsync(RECHECK_MILLISECONDS));

      expect(countReads(fetchMock, "0")).toBe(checks + 2);
      expect(countReads(fetchMock, "deep")).toBe(deepReads);
    });

    it("reads the whole submission once when the reading ends, however slow that read is", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      let reading = true;
      const slowRead = Promise.withResolvers<undefined>();
      const fetchMock = withATaskWaiting({
        submission: () => (reading ? READING : DEEP_SUBMISSION),
        deepRead: () => (reading ? Promise.resolve() : slowRead.promise),
      });
      vi.stubGlobal("fetch", fetchMock);

      renderAt("/Submissions/demo-1");
      await waitFor(() => expect(screen.getByRole("button", { name: "Stop reading" })).toBeEnabled());
      const deepReads = countReads(fetchMock, "deep");
      reading = false;
      for (let check = 0; check < 4; check++) {
        await act(() => vi.advanceTimersByTimeAsync(RECHECK_MILLISECONDS));
      }

      expect(countReads(fetchMock, "deep")).toBe(deepReads + 1);
      expect(screen.getByRole("button", { name: "Stop reading" })).toBeEnabled();
      await act(async () => {
        slowRead.resolve(undefined);
        await slowRead.promise;
      });
      await waitFor(() => expect(screen.getByRole("button", { name: "Stop reading" })).toBeDisabled());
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

    it("goes back to reading the request once the step is done, and reads it again", async () => {
      withATaskWaiting();
      const user = userEvent.setup();
      renderAt("/Submissions/demo-1.edit");

      await user.click(await screen.findByRole("button", { name: SEND_LABEL }));

      // In the order it happens: the page changes mode at once, then reads the submission again
      expect(await screen.findByRole("button", { name: "View", pressed: true })).toBeInTheDocument();
      expect(await screen.findByText("Test my drug")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: SEND_LABEL })).toBeNull();
    });

    it("leaves the reader where they went when the step completes after they left", async () => {
      const completion = Promise.withResolvers<undefined>();
      withATaskWaiting({ completion: completion.promise });
      const user = userEvent.setup();
      render(
        <MemoryRouter initialEntries={["/Submissions/demo-1.edit"]}>
          <Routes>
            <Route path="/" element={<LocationProbe />} />
            <Route path="*" element={<SubmissionView />} />
          </Routes>
        </MemoryRouter>,
        { wrapper: NoticeProvider }
      );
      await user.click(await screen.findByRole("button", { name: SEND_LABEL }));

      await user.click(screen.getByRole("link", { name: "← Back to the dashboard" }));
      await act(async () => {
        completion.resolve(undefined);
        await completion.promise;
      });

      expect(probedPath()).toBe("/");
    });
  });

  describe("switching between reading and filling in", () => {
    it("opens the editor, which asks the server what the form is", async () => {
      const fetchMock = bothModes();
      const user = userEvent.setup();
      renderAt("/Submissions/demo-1");
      await screen.findByText("Test my drug");

      await user.click(screen.getByRole("button", { name: "Edit" }));

      expect(await screen.findByText("This request asks nothing yet.")).toBeInTheDocument();
      expect(fetchMock.mock.calls.map(call => call[0])).toContain("/Submissions/demo-1.form.json");
    });

    it("reads the submission while the editor is open", async () => {
      const fetchMock = bothModes();

      renderAt("/Submissions/demo-1.edit");

      await waitFor(() => expect(fetchMock.mock.calls.map(call => call[0])).toContain("/Submissions/demo-1.deep.json"));
    });

    it("comes back out of the editor, reading the submission afresh", async () => {
      const fetchMock = bothModes();
      const user = userEvent.setup();
      renderAt("/Submissions/demo-1.edit");
      await screen.findByText("This request asks nothing yet.");

      await user.click(screen.getByRole("button", { name: "View" }));

      expect(await screen.findByText("Test my drug")).toBeInTheDocument();
      expect(fetchMock.mock.calls.map(call => call[0])).toContain("/Submissions/demo-1.deep.json");
    });

    it("says which of the two is showing", async () => {
      bothModes();
      renderAt("/Submissions/demo-1.edit");

      expect(await screen.findByRole("button", { name: "Edit", pressed: true })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "View", pressed: false })).toBeInTheDocument();
    });

    it("stays where it is when the mode already showing is chosen again", async () => {
      bothModes();
      const user = userEvent.setup();
      renderAt("/Submissions/demo-1");
      await screen.findByText("Test my drug");

      await user.click(screen.getByRole("button", { name: "View" }));

      expect(screen.getByText("Test my drug")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "View", pressed: true })).toBeInTheDocument();
    });

    it("keeps the way out of a submission that cannot be loaded", async () => {
      stubFetch(() => new Response(null, { status: 403 }));

      renderAt("/Submissions/secret");

      expect(await screen.findByText(/You do not have permission to do this/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Back to the dashboard/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    });
  });
});
