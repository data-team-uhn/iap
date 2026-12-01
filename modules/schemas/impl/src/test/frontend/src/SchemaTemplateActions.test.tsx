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

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import type { SerializedNode } from "@iap/frontend-commons/serializedNode";
import SchemaTemplateActions from "@iap/schemas/SchemaTemplateActions";
import { ReloadTree } from "@iap/schemas/schemaTree";

const PATH = "/Schemas/study/v3/consent";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const requirement = (overrides: Partial<SerializedNode> = {}): SerializedNode => ({
  "@path": PATH, "sling:resourceType": "sch/DocumentRequirement", "label": "Consent form",
  "@events": [ "update", "setTemplate", "removeTemplate", "setGenerationTemplate", "removeGenerationTemplate" ],
  ...overrides,
});

const FILE = { "jcr:primaryType": "nt:file" };

const serve = (refusal?: string) => {
  const fetch = vi.fn((url: string) => Promise.resolve({
    ok: !refusal, status: refusal ? 400 : 200, url, redirected: false,
    json: () => Promise.resolve(refusal ? { error: refusal } : { status: "completed" }),
  } as unknown as Response));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

// What the file dialog hands back. The input is made on the spot and never drawn, so it is caught as it is clicked.
const choosing = (file?: File) => {
  const opened: HTMLInputElement[] = [];
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
    opened.push(this);
    Object.defineProperty(this, "files", { value: file ? [ file ] : [] });
    this.dispatchEvent(new Event("change"));
  });
  return opened;
};

const renderActions = (node: SerializedNode) => {
  const reload = vi.fn();
  render(
    <ReloadTree value={reload}>
      <SchemaTemplateActions node={node} />
    </ReloadTree>,
    { wrapper: NoticeProvider },
  );
  return reload;
};

describe("SchemaTemplateActions", () => {
  it("uploads the file picked as the requirement's template, then reads the tree again", async () => {
    const fetch = serve();
    choosing(new File([ "%PDF" ], "consent.pdf", { type: "application/pdf" }));
    const reload = renderActions(requirement());

    fireEvent.click(screen.getByRole("button", { name: "Upload template" }));

    await waitFor(() => { expect(reload).toHaveBeenCalled(); });
    const [ url, init ] = fetch.mock.calls[0] as unknown as [ string, RequestInit ];
    expect(url).toBe(`${PATH}.setTemplate.json`);
    expect(((init.body as FormData).get("file") as File).name).toBe("consent.pdf");
    expect(await screen.findByText("Template uploaded")).toBeInTheDocument();
  });

  it("uploads a template to generate from as the generation template, apart from the blank", async () => {
    const fetch = serve();
    choosing(new File([ "PK" ], "letter.docx", { type: DOCX }));
    const reload = renderActions(requirement());

    fireEvent.click(screen.getByRole("button", { name: "Generate from a template" }));

    await waitFor(() => { expect(reload).toHaveBeenCalled(); });
    const [ url ] = fetch.mock.calls[0] as unknown as [ string, RequestInit ];
    expect(url).toBe(`${PATH}.setGenerationTemplate.json`);
    expect(await screen.findByText("Template to generate from uploaded")).toBeInTheDocument();
  });

  it("offers only a .docx to generate from, and anything for a blank", () => {
    serve();
    const opened = choosing();
    renderActions(requirement());
    fireEvent.click(screen.getByRole("button", { name: "Generate from a template" }));
    fireEvent.click(screen.getByRole("button", { name: "Upload template" }));

    expect(opened[0].accept).toBe(`.docx,${DOCX}`);
    expect(opened[1].accept).toBe("");
  });

  it("sends nothing when the file dialog was dismissed", () => {
    const fetch = serve();
    choosing();
    renderActions(requirement());

    fireEvent.click(screen.getByRole("button", { name: "Upload template" }));

    expect(fetch).not.toHaveBeenCalled();
  });

  it("says why a template was refused, in the engine's own words", async () => {
    serve("A template Consent form is generated from has to be a Word (.docx) file");
    choosing(new File([ "%PDF" ], "consent.pdf", { type: "application/pdf" }));
    const reload = renderActions(requirement());

    fireEvent.click(screen.getByRole("button", { name: "Generate from a template" }));

    expect(await screen.findByText("The template was not uploaded")).toBeInTheDocument();
    expect(screen.getByText(/has to be a Word \(\.docx\) file/)).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("offers to replace or remove a blank already there", async () => {
    const fetch = serve();
    const reload = renderActions(requirement({ template: FILE }));

    expect(screen.getByRole("button", { name: "Replace template" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove template" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/no longer offered a blank/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove template" }));

    await waitFor(() => { expect(reload).toHaveBeenCalled(); });
    const [ url, init ] = fetch.mock.calls[0] as unknown as [ string, RequestInit ];
    expect(url).toBe(`${PATH}.removeTemplate.json`);
    expect((init.body as URLSearchParams).get("content")).toBe("null");
  });

  it("offers to stop generating a document, and says what that means for the submitter", async () => {
    const fetch = serve();
    const reload = renderActions(requirement({ generationTemplate: FILE }));

    expect(screen.getByRole("button", { name: "Replace the template it is generated from" })).toBeInTheDocument();
    // Its own removal, which leaves any blank alone
    expect(screen.queryByRole("button", { name: "Remove template" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/submitters provide it themselves/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop generating" }));

    await waitFor(() => { expect(reload).toHaveBeenCalled(); });
    const [ url ] = fetch.mock.calls[0] as unknown as [ string, RequestInit ];
    expect(url).toBe(`${PATH}.removeGenerationTemplate.json`);
  });

  it("offers nothing the server does not", () => {
    renderActions(requirement({ "@events": [ "update" ], "template": FILE, "generationTemplate": FILE }));

    expect(screen.queryByRole("button", { name: /template|generating/i })).toBeNull();
  });
});
