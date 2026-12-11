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
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";

import { clearActions } from "@iap/frontend-commons/actionsManager";
import {
  useAppBarBackArrow,
  useAppBarMenuNoticeText,
  useIsAppBarNavShown,
} from "@iap/frontend-commons/appBarSlot";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFailingFetch, stubFetch, type FetchRoute } from "@iap/frontend-commons/fetch.fixture";
import { getPageCrumbs } from "@iap/frontend-commons/pageCrumbs";
import { useIsWorkspacePage } from "@iap/frontend-commons/workspacePage";
import { loadExtensions } from "@iap/ui-extension/extensionManager";
import WorkflowEditor from "@iap/workflows/WorkflowEditor";
import type { WorkflowVersionActionProps } from "@iap/workflows/WorkflowVersionActions";
import WorkflowVersionEditAction from "@iap/workflows/WorkflowVersionEditAction";

import { isTagSearch, LIFECYCLE_TAGS } from "./lifecycleTags.fixture";

// The canvas is covered by its own suite; here it just reports itself ready and serializes a known
// diagram. That keeps these tests about the page around it -- what's open, and the save.
const { canvasProps } = vi.hoisted(() => ({ canvasProps: [] as Record<string, unknown>[] }));

vi.mock("@iap/workflows/BpmnEditor", () => ({
  default: (props: Record<string, unknown>) => {
    canvasProps.push(props);
    return (
      <div data-testid="bpmn-canvas">
        <button
          type="button"
          onClick={() => (props.onDirtyChange as (dirty: boolean) => void)(true)}
        >
          pretend to draw
        </button>
      </div>
    );
  },
}));

// The version's actions, as the repository contributes them: the one this page used to write itself
vi.mock("@iap/ui-extension/extensionManager", () => ({ loadExtensions: vi.fn() }));

const mockedLoadExtensions = vi.mocked(loadExtensions);

// The canvas reporting itself ready, with what it would serialize and what is wrong with it
const ready = (serialize = () => Promise.resolve("<drawn/>")) =>
  (latestCanvas().onReady as (editor: unknown) => void)({ serialize });

// What the editor says when the saved process has problems
const PROBLEMS_TITLE = "The workflow was saved, but its process has problems to fix before it can be activated.";

const VERSION_PATH = "/Workflows/review/2-0";

const definition = {
  "jcr:primaryType": "wf:WorkflowDefinition",
  "title": "Standard review",
  "1-0": {
    "jcr:primaryType": "wf:WorkflowVersion",
    "version": "1.0",
    "tags": ["active"],
    "@events": [ "retire" ],
  },
  "2-0": {
    "jcr:primaryType": "wf:WorkflowVersion",
    "version": "2.0",
    "description": "With an escalation",
    "tags": ["draft"],
    "@events": [ "activate", "startTrial", "save" ],
  },
};

// Serves the workflow's definition `body`, and the lifecycle tag definitions
const serving = (body: unknown): FetchRoute => request =>
  jsonResponse(isTagSearch(request.url) ? LIFECYCLE_TAGS : body);

const stubServer = (body: unknown = definition) => stubFetch(serving(body));

// The same, but the version's own node, as read back after a save, is `node`
const stubServerReadingBack = (node: Record<string, unknown>) =>
  stubFetch({ [`${VERSION_PATH}.0.json`]: jsonResponse(node) }, serving(definition));

// Wherever the router stands, query and all: which page a version is opened on is asked for there,
// so a URL without it would not say whether the editor or the viewer was arrived at.
function CurrentUrl() {
  const { pathname, search } = useLocation();
  return <div data-testid="url">{`${pathname}${search}`}</div>;
}

// Somewhere to go that is not this page, for what happens once it is left.
const ELSEWHERE = "/elsewhere";

// Renders the page the way the console does: the version's path and whether the URL asked to edit it
// are worked out from the URL there and handed over, so this page is a function of the two. The router
// is a data router, as the console's is: leaving with unsaved changes is caught by a blocker, which only
// a data router supports.
const renderEditor = (options: { edit?: boolean; path?: string } = {}) => {
  const { edit = false, path = VERSION_PATH } = options;
  const url = `/admin/workflows${path}${edit ? ".edit" : ""}`;
  const router = createMemoryRouter([
    { path: ELSEWHERE, element: <CurrentUrl /> },
    {
      path: "*",
      element: (
        <>
          <WorkflowEditor path={path} homepage={{ path: "/Workflows", title: "Workflows" }} editing={edit} />
          <CurrentUrl />
        </>
      ),
    },
  ], { initialEntries: [ url ] });
  return {
    router,
    ...render(
      <ThemeProvider theme={appTheme} defaultMode="light">
        <RouterProvider router={router} />
      </ThemeProvider>,
      { wrapper: NoticeProvider },
    ),
  };
};

// Moves the router the way a breadcrumb, a menu entry or the browser's Back button would.
const navigateTo = async (router: ReturnType<typeof createMemoryRouter>, url: string) => {
  await act(async () => {
    await router.navigate(url);
  });
};

// Where the router ended up.
const currentUrl = () => screen.getByTestId("url").textContent;

// The canvas's props as of its latest render.
const latestCanvas = () => canvasProps.at(-1) ?? {};

beforeEach(() => {
  canvasProps.length = 0;
  clearActions();
  mockedLoadExtensions.mockResolvedValue([ { "ext:render": WorkflowVersionEditAction } ]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WorkflowEditor", () => {
  it("asks the shell for the whole screen, and for a back arrow, for as long as it is shown", async () => {
    stubServer();
    // What the shell around the page reads
    function Shell() {
      const back = useAppBarBackArrow() ? "back arrow" : "logo";
      const layout = useIsWorkspacePage() ? "whole screen" : "ordinary page";
      return <span>{`${back}, ${layout}`}</span>;
    }

    const { unmount } = renderEditor();
    render(<Shell />);

    expect(await screen.findByText("back arrow, whole screen")).toBeInTheDocument();
    unmount();
    expect(await screen.findByText("logo, ordinary page")).toBeInTheDocument();
  });

  it("hides the app bar's navigation links", async () => {
    stubServer();
    const shown = vi.fn();
    function Shown() {
      shown(useIsAppBarNavShown());
      return null;
    }

    renderEditor();
    render(<Shown />);

    await waitFor(() => expect(shown).toHaveBeenLastCalledWith(false));
  });

  it("names the version it has open, with its lifecycle", async () => {
    stubServer();

    renderEditor();

    // The workflow it belongs to heads the title, as a schema heads its versions' pages
    expect(await screen.findByRole("heading", { name: "Standard review" })).toBeInTheDocument();
    expect(screen.getByText("Version 2.0")).toBeInTheDocument();
    expect(await screen.findByText("Draft")).toBeInTheDocument();
    // The description is not on the bar's line, only under "More details"
    await userEvent.click(screen.getByRole("button", { name: /More details/ }));
    expect(await screen.findByText("With an escalation")).toBeInTheDocument();
    // The page has no link of its own back to the workflow. The app bar's back arrow leads to the last of the
    // crumbs the page adds.
    expect(screen.queryByRole("link", { name: /Standard review/ })).not.toBeInTheDocument();
    expect(getPageCrumbs()).toEqual([
      { path: "/admin/workflows/Workflows", label: "Workflows" },
      { path: "/admin/workflows/Workflows/review", label: "Standard review" },
    ]);
  });

  it("offers to edit a draft it is only showing, at the same URL asked the other way", async () => {
    // The editor is this version opened for editing, not a page below it -- the same move the
    // workflow's own listing offers.
    stubServer();

    renderEditor();

    expect(await screen.findByRole("link", { name: "Edit" }))
      .toHaveAttribute("href", "/admin/workflows/Workflows/review/2-0.edit");
  });

  it("offers no editing of a version no longer a draft", async () => {
    // Whatever is being followed is not changed from here, so there is nothing to offer
    stubServer();

    renderEditor({ path: "/Workflows/review/1-0" });

    await screen.findByRole("heading", { name: /Standard review/ });
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("does not offer to edit what is already open for editing", async () => {
    stubServer();

    renderEditor({ edit: true });

    await screen.findByRole("heading", { name: /Standard review/ });
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("offers the version's own actions beside its title while only showing it", async () => {
    mockedLoadExtensions.mockResolvedValue([
      { "ext:render": ({ version }: WorkflowVersionActionProps) => <span>{`acts on ${version.version}`}</span> },
    ]);
    stubServer();

    const { unmount } = renderEditor();
    expect(await screen.findByText("acts on 2.0")).toBeInTheDocument();
    unmount();

    // Not while it is being edited: moving it elsewhere in its lifecycle would leave the diagram half-saved
    renderEditor({ edit: true });
    await screen.findByRole("button", { name: "Save" });
    expect(screen.queryByText("acts on 2.0")).not.toBeInTheDocument();
  });

  it("reads the workflow again when one of the version's actions asks", async () => {
    // Moving the version in its lifecycle changes what this page says about it
    const user = userEvent.setup();
    const reloadingAction = ({ reload }: WorkflowVersionActionProps) => (
      <button type="button" onClick={reload}>reload</button>
    );
    mockedLoadExtensions.mockResolvedValue([ { "ext:render": reloadingAction } ]);
    const fetchMock = stubServer();
    renderEditor();
    const button = await screen.findByRole("button", { name: "reload" });
    const readsBefore = fetchMock.mock.calls.length;

    await user.click(button);

    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(readsBefore));
  });

  it("leads back to the workflow once one of the version's actions takes the version away", async () => {
    const user = userEvent.setup();
    const removingAction = ({ removed }: WorkflowVersionActionProps) => (
      <button type="button" onClick={removed}>remove</button>
    );
    mockedLoadExtensions.mockResolvedValue([ { "ext:render": removingAction } ]);
    stubServer();
    renderEditor();

    await user.click(await screen.findByRole("button", { name: "remove" }));

    await waitFor(() => expect(currentUrl()).toBe("/admin/workflows/Workflows/review"));
  });

  it("offers no way to write anything in view mode", async () => {
    stubServer();

    renderEditor();

    await screen.findByRole("heading", { name: /Standard review/ });
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    // The canvas is asked for a viewer, and is not offered anything to serialize into
    expect(latestCanvas().editable).toBe(false);
  });

  it("saves the diagram in edit mode, and stops saying there are unsaved changes", async () => {
    const user = userEvent.setup();
    const fetchMock = stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    // The page is handed the means to serialize once the canvas is ready
    ready();

    await user.click(screen.getByRole("button", { name: "pretend to draw" }));
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    const save = fetchMock.mock.calls.find(call => call[1]?.method === "POST");
    expect(save?.[0]).toBe(`${VERSION_PATH}.save.json`);
    // The diagram is a plain payload part of the save request, named after the file it becomes.
    expect((save?.[1]?.body as FormData).get("bpmn.xml")).toBeInstanceOf(File);
    expect(await screen.findByText("The workflow was saved")).toBeInTheDocument();

    // And the confirmation can be dismissed, being a report of something already done
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByText("The workflow was saved")).not.toBeInTheDocument());
  });

  it("has the app bar mark its menu, where a phone keeps Save, while there are unsaved changes", async () => {
    const user = userEvent.setup();
    stubServer();
    function Mark() {
      return <span>{`marked: ${useAppBarMenuNoticeText() ?? "no"}`}</span>;
    }
    renderEditor({ edit: true });
    render(<Mark />);
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();
    expect(screen.getByText("marked: no")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "pretend to draw" }));
    expect(screen.getByText("marked: unsaved changes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("marked: no")).toBeInTheDocument();
  });

  it("saves and then shows the version, on the same URL without the editor asked for", async () => {
    const user = userEvent.setup();
    const fetchMock = stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();
    await user.click(screen.getByRole("button", { name: "pretend to draw" }));

    await user.click(screen.getByRole("button", { name: "Save and view" }));

    await waitFor(() => expect(currentUrl()).toBe("/admin/workflows/Workflows/review/2-0"));
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1);
  });

  it("saves and then closes onto the workflow the version belongs to", async () => {
    const user = userEvent.setup();
    const fetchMock = stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();
    await user.click(screen.getByRole("button", { name: "pretend to draw" }));

    await user.click(screen.getByRole("button", { name: "Save and close" }));

    await waitFor(() => expect(currentUrl()).toBe("/admin/workflows/Workflows/review"));
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1);
  });

  it("stays where the unsaved diagram is when a save on its way somewhere is refused", async () => {
    // Leaving would take the only copy of what was drawn with it, so a refusal is reported here and
    // offered again rather than navigated past
    const user = userEvent.setup();
    stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();

    stubFailingFetch(403);
    await user.click(screen.getByRole("button", { name: "Save and close" }));

    expect(await screen.findByText("The workflow version 2.0 could not be saved")).toBeInTheDocument();
    expect(currentUrl()).toBe("/admin/workflows/Workflows/review/2-0.edit");
  });

  it("says what is wrong when the saved process has problems, and stays on the page", async () => {
    const user = userEvent.setup();
    const problems = [ "A task has no type (task1)", "An arc has no target (flow2)" ];
    stubServerReadingBack({ ...definition["2-0"], "parseProblems": problems });
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();
    await user.click(screen.getByRole("button", { name: "pretend to draw" }));

    await user.click(screen.getByRole("button", { name: "Save and close" }));

    expect(await screen.findByText(PROBLEMS_TITLE)).toBeInTheDocument();
    expect(screen.getByText(/A task has no type \(task1\)\s*An arc has no target \(flow2\)/)).toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    expect(currentUrl()).toBe("/admin/workflows/Workflows/review/2-0.edit");
  });

  it("reports a problem as an error, even a single one stored as a string", async () => {
    const user = userEvent.setup();
    stubServerReadingBack({ ...definition["2-0"], "parseProblems": "A task has no type (task1)" });
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();

    await user.click(screen.getByRole("button", { name: "Save" }));

    const report = (await screen.findByText(PROBLEMS_TITLE))
      .closest("[role=alert]");
    expect(report).toHaveTextContent("A task has no type (task1)");
    expect(report?.className).toMatch(/colorError/);
  });

  it("keeps the plain confirmation when the saved version cannot be read back", async () => {
    const user = userEvent.setup();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubFetch({ [`GET ${VERSION_PATH}.0.json`]: new Response(null, { status: 500, statusText: "Broken" }) },
      serving(definition));
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("The workflow was saved")).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("has the browser warn before a page with unsaved changes is left", async () => {
    // The page's own header says the same thing, but only the browser's warning can interrupt a
    // reload or a closed tab, and it only appears for a cancelled beforeunload
    const user = userEvent.setup();
    stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });

    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await user.click(screen.getByRole("button", { name: "pretend to draw" }));
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);

    expect(dirty.defaultPrevented).toBe(true);
  });

  it("asks before leaving unsaved changes for another page of the app", async () => {
    // Moving within the app unloads nothing, so the browser's own warning never comes
    const user = userEvent.setup();
    stubServer();
    const { router } = renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    await user.click(screen.getByRole("button", { name: "pretend to draw" }));

    await navigateTo(router, "/admin/workflows/Workflows/review");
    expect(await screen.findByRole("dialog", { name: "Leave without saving?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stay" }));
    expect(currentUrl()).toBe("/admin/workflows/Workflows/review/2-0.edit");

    await navigateTo(router, "/admin/workflows/Workflows/review");
    await user.click(await screen.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(currentUrl()).toBe("/admin/workflows/Workflows/review"));
  });

  it("still has unsaved changes when the workflow changed while the save was out", async () => {
    // What was sent was serialized before that change, so the change is not saved
    const user = userEvent.setup();
    let answerSave: (response: Response) => void = () => undefined;
    const fetchMock = stubFetch(
      request => request.method === "POST" ? new Promise<Response>(resolve => { answerSave = resolve; }) : undefined,
      serving(definition));
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();
    await user.click(screen.getByRole("button", { name: "pretend to draw" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(call => call[1]?.method === "POST")).toBe(true));

    await user.click(screen.getByRole("button", { name: "pretend to draw" }));
    await act(async () => {
      answerSave(jsonResponse({ status: "completed" }));
    });

    expect(await screen.findByText("The workflow was saved")).toBeInTheDocument();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("does nothing on a Retry once the page that failed has been left", async () => {
    // The report outlives the page, and the page it would save from is gone
    const user = userEvent.setup();
    stubServer();
    const { router } = renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();
    stubFailingFetch(403);
    await user.click(screen.getByRole("button", { name: "Save and close" }));
    expect(await screen.findByText("The workflow version 2.0 could not be saved")).toBeInTheDocument();

    await navigateTo(router, ELSEWHERE);
    const fetchMock = stubServer();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0);
    expect(currentUrl()).toBe(ELSEWHERE);
  });

  it("reports a save the server refused, and offers to try again", async () => {
    const user = userEvent.setup();
    stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });
    ready();

    stubFailingFetch(403);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("The workflow version 2.0 could not be saved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("does nothing on Save until the canvas is ready to serialize", async () => {
    const user = userEvent.setup();
    const fetchMock = stubServer();
    renderEditor({ edit: true });
    await screen.findByRole("heading", { name: /Standard review/ });

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toEqual([]);
  });

  it("shows an active version read-only even when asked to edit it, and says why", async () => {
    // The URL can always be typed; what a version's lifecycle allows is not the URL's decision
    stubServer();

    renderEditor({ edit: true, path: "/Workflows/review/1-0" });

    expect(await screen.findByText(/Only a draft can be edited/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(latestCanvas().editable).toBe(false);
  });

  it("says as much for a retired version asked to be edited", async () => {
    stubServer({
      "jcr:primaryType": "wf:WorkflowDefinition",
      "title": "Standard review",
      "1-0": { "jcr:primaryType": "wf:WorkflowVersion", "version": "1.0", "tags": ["retired"] },
    });

    renderEditor({ edit: true, path: "/Workflows/review/1-0" });

    expect(await screen.findByText(/version 1.0 is shown read-only/)).toBeInTheDocument();
    expect(screen.getByText(/create a new draft from it/)).toBeInTheDocument();
  });

  it("refuses to edit a version in no lifecycle, and offers a draft instead", async () => {
    // A version with no lifecycle tag is not a draft, so the one version whose lifecycle is least
    // certain is not the one freely editable. It opens read-only, and the way forward is a copy
    stubServer({
      "jcr:primaryType": "wf:WorkflowDefinition",
      "title": "Standard review",
      "1-0": { "jcr:primaryType": "wf:WorkflowVersion", "version": "1.0", "tags": ["sensitive"] },
    });

    renderEditor({ edit: true, path: "/Workflows/review/1-0" });

    expect(await screen.findByText(/version 1.0 is shown read-only/)).toBeInTheDocument();
    expect(screen.getByText(/create a new draft from it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(latestCanvas().editable).toBe(false);
  });

  it("offers no way into the editor for a version in no lifecycle", async () => {
    stubServer({
      "jcr:primaryType": "wf:WorkflowDefinition",
      "title": "Standard review",
      "1-0": { "jcr:primaryType": "wf:WorkflowVersion", "version": "1.0", "tags": ["sensitive"] },
    });

    renderEditor({ edit: false, path: "/Workflows/review/1-0" });

    expect(await screen.findByText("Version 1.0")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows a version on trial read-only, and says how to change it", async () => {
    // A trial is tried as it stands; what it is changed by is being returned to a draft, which is
    // the one thing this notice can usefully point at
    stubServer({
      "jcr:primaryType": "wf:WorkflowDefinition",
      "title": "Standard review",
      "1-0": {
        "jcr:primaryType": "wf:WorkflowVersion", "version": "1.0", "tags": ["trial"],
        "@events": [ "activate", "returnToDraft", "draft" ],
      },
    });

    renderEditor({ edit: true, path: "/Workflows/review/1-0" });

    expect(await screen.findByText(/return it to being a draft/)).toBeInTheDocument();
    expect(await screen.findByText("Trial")).toBeInTheDocument();
    expect(latestCanvas().editable).toBe(false);
  });

  it("names a version with no label of its own by its node name", async () => {
    stubServer({
      "jcr:primaryType": "wf:WorkflowDefinition",
      "title": "Standard review",
      "2-0": { "jcr:primaryType": "wf:WorkflowVersion", "tags": ["draft"] },
    });

    renderEditor();

    expect(await screen.findByText("Version 2-0")).toBeInTheDocument();
    expect(screen.getByText("Standard review")).toBeInTheDocument();
  });

  it("displays whatever is at the path when the workflow has no such version", async () => {
    stubServer();

    renderEditor({ path: "/Workflows/review/9-9" });

    expect(await screen.findByText(/has no version stored at \/Workflows\/review\/9-9/)).toBeInTheDocument();
    expect(screen.getByTestId("bpmn-canvas")).toBeInTheDocument();
  });

  it("reports a workflow it could not read, and retries on request", async () => {
    const user = userEvent.setup();
    stubFailingFetch(500);
    renderEditor();
    const report = await screen.findByRole("alert");
    expect(report).toHaveTextContent("This workflow version could not be loaded");
    // Named by what the path says until the workflow is read
    expect(screen.getByRole("heading", { level: 1, name: "review" })).toBeInTheDocument();
    expect(screen.getByText("Version 2-0")).toBeInTheDocument();
    expect(getPageCrumbs()).toContainEqual({ path: "/admin/workflows/Workflows/review", label: "review" });

    stubServer();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("heading", { name: /Standard review/ })).toBeInTheDocument();
  });
});
