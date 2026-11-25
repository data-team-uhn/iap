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

import { type ReactNode } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";

import { clearActions } from "@iap/frontend-commons/actionsManager";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, sentRequests, stubFailingFetch, stubFetch } from "@iap/frontend-commons/fetch.fixture";
import { loadExtensions } from "@iap/ui-extension/extensionManager";
import type { WorkflowSummary, WorkflowVersionSummary } from "@iap/workflows/workflowModel";
import WorkflowVersionActions, { type WorkflowVersionActionProps } from "@iap/workflows/WorkflowVersionActions";
import WorkflowVersionActivateAction from "@iap/workflows/WorkflowVersionActivateAction";
import WorkflowVersionDraftAction from "@iap/workflows/WorkflowVersionDraftAction";
import WorkflowVersionPropertiesAction from "@iap/workflows/WorkflowVersionPropertiesAction";
import WorkflowVersionRedraftAction from "@iap/workflows/WorkflowVersionRedraftAction";
import WorkflowVersionRetireAction from "@iap/workflows/WorkflowVersionRetireAction";
import WorkflowVersionTrialAction from "@iap/workflows/WorkflowVersionTrialAction";

vi.mock("@iap/ui-extension/extensionManager", () => ({ loadExtensions: vi.fn() }));

const mockedLoadExtensions = vi.mocked(loadExtensions);

// A stubbed fetch: the URL, and the request options a write carries.
// A version's lifecycle tag
type Lifecycle = "draft" | "trial" | "active" | "retired";

// What the server offers on a version with each lifecycle tag: the guards on the version workflows' start
// events
const OFFERED: Record<Lifecycle, string[]> = {
  draft: [ "activate", "startTrial", "save", "saveProperties" ],
  trial: [ "activate", "returnToDraft" ],
  active: [ "retire" ],
  retired: [ "activate" ],
};

const version = (label: string, lifecycle: Lifecycle | null): WorkflowVersionSummary => ({
  name: label.replace(".", "-"),
  path: `/Workflows/review/${label.replace(".", "-")}`,
  version: label,
  description: "",
  tags: lifecycle === null ? [] : [ lifecycle ],
  lastModified: "",
  "@events": lifecycle === null ? [] : OFFERED[lifecycle],
});

const workflow = (...versions: WorkflowVersionSummary[]): WorkflowSummary => ({
  path: "/Workflows/review",
  name: "review",
  title: "Standard review",
  active: true,
  retired: false,
  created: "",
  lastModified: "",
  "@events": [ "createVersion", "save" ],
  versions,
});

// The props every action receives, with the callback watchable.
const propsFor = (target: WorkflowVersionSummary, host: WorkflowSummary) => ({
  version: target,
  workflow: host,
  reload: vi.fn(),
});

// Wherever the router ended up, as text: a navigation is then asserted on as the destination the
// user arrives at rather than as a call that was made.
function Destination() {
  // Query and all: which page a version is opened on is asked for there, so a destination without it
  // would not say which one the user arrived at
  const { pathname, search } = useLocation();
  return <div>{`went to ${pathname}${search}`}</div>;
}

// Renders an action inside a router that displays wherever it navigates to.
const renderAction = (
  Action: (props: WorkflowVersionActionProps) => ReactNode,
  props: WorkflowVersionActionProps,
) => render(
  <ThemeProvider theme={appTheme} defaultMode="light">
    <MemoryRouter initialEntries={["/admin/workflows/Workflows/review"]}>
      <Routes>
        <Route path="/admin/workflows/Workflows/review" element={<Action {...props} />} />
        <Route path="*" element={<Destination />} />
      </Routes>
    </MemoryRouter>
  </ThemeProvider>,
  { wrapper: NoticeProvider },
);

// An engine that runs every event it is given. One that created something answers with its path.
const stubEngine = (created?: string) => stubFetch(() => created === undefined
  ? jsonResponse({ status: "completed" })
  : jsonResponse({ status: "created", path: created }, 201));

// An engine that refused the event, in the words it refused it with.
const stubRefusingFetch = (status: number, error: string) => stubFailingFetch(status, { body: { error } });

// The move the latest lifecycle event asked for, which is the event's own name.
const moveAskedFor = () =>
  sentRequests().filter(request => request.url.startsWith("/Workflows/")).at(-1)?.url.split(".")[1];

beforeEach(() => {
  clearActions();
  mockedLoadExtensions.mockResolvedValue([]);
});

afterEach(() => vi.unstubAllGlobals());

// Each action decided by an event on the version, how it is found, and that event
const ACTIONS: [ string, "button" | "link", (props: WorkflowVersionActionProps) => ReactNode, string ][] = [
  [ "Activate", "button", WorkflowVersionActivateAction, "activate" ],
  [ "Start trial", "button", WorkflowVersionTrialAction, "startTrial" ],
  [ "Return to draft", "button", WorkflowVersionRedraftAction, "returnToDraft" ],
  [ "Retire", "button", WorkflowVersionRetireAction, "retire" ],
  [ "Edit properties", "button", WorkflowVersionPropertiesAction, "saveProperties" ],
];

describe("every version action", () => {
  it.each(ACTIONS)("offers %s exactly where the server offers its event", (name, role, Action, event) => {
    // The lifecycle says nothing each time, so only the events can decide
    const offered = { ...version("2.0", null), "@events": [ event ] };
    const { unmount } = renderAction(Action, propsFor(offered, workflow(offered)));
    expect(screen.getByRole(role, { name })).toBeInTheDocument();
    unmount();

    const withheld = { ...version("2.0", "draft"), "@events": [] };
    renderAction(Action, propsFor(withheld, workflow(withheld)));
    expect(screen.queryByRole(role, { name })).not.toBeInTheDocument();
  });
});

describe("WorkflowVersionActions", () => {
  it("renders the contributed actions, in the order the repository lists them", async () => {
    const first = () => <span>first action</span>;
    const second = () => <span>second action</span>;
    mockedLoadExtensions.mockResolvedValue([
      { "ext:render": first },
      { "ext:render": second },
    ]);
    const draft = version("1.0", "draft");

    render(<WorkflowVersionActions {...propsFor(draft, workflow(draft))} />);

    expect(await screen.findByText("first action")).toBeInTheDocument();
    const rendered = screen.getAllByText(/action$/).map(node => node.textContent);
    expect(rendered).toEqual(["first action", "second action"]);
  });

  it("stops caring about the actions it asked for once it is gone", async () => {
    // The extension point resolves after the page has moved on; nothing is set on a component that
    // no longer exists
    let resolveActions: (extensions: Record<string, unknown>[]) => void = () => undefined;
    mockedLoadExtensions.mockReturnValue(new Promise<Record<string, unknown>[]>(resolve => {
      resolveActions = resolve;
    }));
    const draft = version("1.0", "draft");
    const { unmount } = render(<WorkflowVersionActions {...propsFor(draft, workflow(draft))} />);

    unmount();
    resolveActions([ { "ext:render": () => <span>late action</span> } ]);

    await waitFor(() => expect(screen.queryByText("late action")).not.toBeInTheDocument());
  });

  it("renders nothing at all when no action applies", async () => {
    const draft = version("1.0", "draft");

    const { container } = render(<WorkflowVersionActions {...propsFor(draft, workflow(draft))} />);

    await waitFor(() => expect(mockedLoadExtensions).toHaveBeenCalled());
    expect(container).not.toHaveTextContent(/\w/);
  });
});

describe("the activate action", () => {
  it("names the version that will be retired, and promotes on confirmation", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const active = version("1.0", "active");
    const draft = version("2.0", "draft");
    const props = propsFor(draft, workflow(active, draft));
    renderAction(WorkflowVersionActivateAction, props);

    await user.click(screen.getByRole("button", { name: "Activate" }));
    const dialog = await screen.findByRole("dialog");
    // The retirement is the part that cannot be seen from the row the button sits in
    expect(dialog).toHaveTextContent("Version 1.0 is retired in the same step");
    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/Workflows/review/2-0.activate.json",
      expect.objectContaining({ method: "POST" }));
    expect(moveAskedFor()).toBe("activate");
    expect(await screen.findByText("Version 2.0 is now the active version of Standard review")).toBeInTheDocument();
  });

  it("says that nothing is retired when the workflow has no active version", async () => {
    const user = userEvent.setup();
    stubEngine();
    const draft = version("1.0", "draft");
    renderAction(WorkflowVersionActivateAction, propsFor(draft, workflow(draft)));

    await user.click(screen.getByRole("button", { name: "Activate" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("no active version at the moment");
  });

  it("keeps the confirmation open and reports what the server refused", async () => {
    const user = userEvent.setup();
    stubRefusingFetch(409, "Only a draft version can be activated");
    const draft = version("1.0", "draft");
    const props = propsFor(draft, workflow(draft));
    renderAction(WorkflowVersionActivateAction, props);

    await user.click(screen.getByRole("button", { name: "Activate" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    expect(await within(dialog).findByText("Only a draft version can be activated")).toBeInTheDocument();
    expect(props.reload).not.toHaveBeenCalled();
  });

  it("names an unlabelled version, and the unlabelled one it supersedes, by node name", async () => {
    const user = userEvent.setup();
    stubEngine();
    const active = { ...version("1.0", "active"), version: "" };
    const draft = { ...version("2.0", "draft"), version: "" };
    renderAction(WorkflowVersionActivateAction, propsFor(draft, workflow(active, draft)));

    await user.click(screen.getByRole("button", { name: "Activate" }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAccessibleName("Activate version 2-0?");
    expect(dialog).toHaveTextContent("Version 1-0 is retired in the same step");
  });

  it("promotes a version that has been on trial", async () => {
    // A trial is exactly a version being considered for this, so it is promoted the same way a draft
    // is — and supersedes what was running, which the confirmation still has to say
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const active = version("1.0", "active");
    const trial = version("2.0", "trial");
    const props = propsFor(trial, workflow(active, trial));
    renderAction(WorkflowVersionActivateAction, props);

    await user.click(screen.getByRole("button", { name: "Activate" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/Workflows/review/2-0.activate.json",
      expect.objectContaining({ method: "POST" }));
    expect(moveAskedFor()).toBe("activate");
  });

  it("brings a retired version back, retiring the one that replaced it", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const retired = version("1.0", "retired");
    const active = version("2.0", "active");
    const props = propsFor(retired, workflow(retired, active));
    renderAction(WorkflowVersionActivateAction, props);

    await user.click(screen.getByRole("button", { name: "Activate" }));
    const dialog = await screen.findByRole("dialog", { name: "Activate version 1.0?" });
    expect(dialog).toHaveTextContent("Version 2.0 is retired in the same step");
    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/Workflows/review/1-0.activate.json",
      expect.objectContaining({ method: "POST" }));
  });

  it("is not offered for a version that is already active, or is in no lifecycle", () => {
    for (const lifecycle of [ "active", null ] as (Lifecycle | null)[]) {
      const target = version("1.0", lifecycle);
      const { unmount } = renderAction(WorkflowVersionActivateAction, propsFor(target, workflow(target)));

      expect(screen.queryByRole("button", { name: "Activate" })).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe("the trial action", () => {
  it("puts a draft on trial once the freeze is confirmed", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const draft = version("2.0", "draft");
    const props = propsFor(draft, workflow(version("1.0", "active"), draft));
    renderAction(WorkflowVersionTrialAction, props);

    await user.click(screen.getByRole("button", { name: "Start trial" }));
    const dialog = await screen.findByRole("dialog", { name: "Put version 2.0 on trial?" });
    // What the confirmation is for: the diagram stops being editable, and this is not an activation
    expect(dialog).toHaveTextContent("stops being editable");
    await user.click(within(dialog).getByRole("button", { name: "Start trial" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/Workflows/review/2-0.startTrial.json",
      expect.objectContaining({ method: "POST" }));
    expect(moveAskedFor()).toBe("startTrial");
    expect(await screen.findByText("Version 2.0 of Standard review is on trial")).toBeInTheDocument();
  });

  it("is offered for a draft only", () => {
    for (const lifecycle of [ "trial", "active", "retired", null ] as (Lifecycle | null)[]) {
      const target = version("1.0", lifecycle);
      const { unmount } = renderAction(WorkflowVersionTrialAction, propsFor(target, workflow(target)));

      expect(screen.queryByRole("button", { name: "Start trial" })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("names a version without a label by its node name", async () => {
    // A version created without a label is still a version, and has to be nameable in the sentence
    // asking about it; its node name is the only other thing it is known by
    const user = userEvent.setup();
    stubEngine();
    const unlabelled = { ...version("2.0", "draft"), version: "" };

    renderAction(WorkflowVersionTrialAction, propsFor(unlabelled, workflow(unlabelled)));
    await user.click(screen.getByRole("button", { name: "Start trial" }));

    expect(await screen.findByRole("dialog", { name: `Put version ${unlabelled.name} on trial?` }))
      .toBeInTheDocument();
  });
});

describe("the return-to-draft action", () => {
  it("takes a trial back to being a draft", async () => {
    const user = userEvent.setup();
    stubEngine();
    const trial = version("2.0", "trial");
    const props = propsFor(trial, workflow(version("1.0", "active"), trial));
    renderAction(WorkflowVersionRedraftAction, props);

    await user.click(screen.getByRole("button", { name: "Return to draft" }));
    const dialog = await screen.findByRole("dialog", { name: "Return version 2.0 to draft?" });
    // The active version is not disturbed by a trial ending, which is the thing worth reassuring about
    expect(dialog).toHaveTextContent("stays active");
    await user.click(within(dialog).getByRole("button", { name: "Return to draft" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(moveAskedFor()).toBe("returnToDraft");
    expect(await screen.findByText("Version 2.0 of Standard review is a draft again")).toBeInTheDocument();
  });

  it("is offered for a trial only", () => {
    // A draft is already one; an active or retired version has instances following it, and is
    // carried forward by drafting a copy instead
    for (const lifecycle of [ "draft", "active", "retired" ] as Lifecycle[]) {
      const target = version("1.0", lifecycle);
      const { unmount } = renderAction(WorkflowVersionRedraftAction, propsFor(target, workflow(target)));

      expect(screen.queryByRole("button", { name: "Return to draft" })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("names a version without a label by its node name", async () => {
    const user = userEvent.setup();
    stubEngine();
    const unlabelled = { ...version("2.0", "trial"), version: "" };
    const props = propsFor(unlabelled, workflow(unlabelled));

    renderAction(WorkflowVersionRedraftAction, props);
    await user.click(screen.getByRole("button", { name: "Return to draft" }));
    const dialog = await screen.findByRole("dialog", { name: `Return version ${unlabelled.name} to draft?` });
    await user.click(within(dialog).getByRole("button", { name: "Return to draft" }));

    expect(await screen.findByText(`Version ${unlabelled.name} of Standard review is a draft again`)).toBeInTheDocument();
  });
});

describe("the retire action", () => {
  it("withdraws the active version once confirmed", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const active = version("1.0", "active");
    const props = propsFor(active, workflow(active));
    renderAction(WorkflowVersionRetireAction, props);

    await user.click(screen.getByRole("button", { name: "Retire" }));
    const dialog = await screen.findByRole("dialog", { name: "Retire version 1.0?" });
    // What the confirmation is for: nothing can start the workflow afterwards
    expect(dialog).toHaveTextContent("No new instances of Standard review can be started");
    await user.click(within(dialog).getByRole("button", { name: "Retire" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/Workflows/review/1-0.retire.json",
      expect.objectContaining({ method: "POST" }));
    expect(moveAskedFor()).toBe("retire");
    expect(await screen.findByText("Version 1.0 is retired, and Standard review has no active version")).toBeInTheDocument();
  });

  it("names a version without a label by its node name", async () => {
    const user = userEvent.setup();
    stubEngine();
    const unlabelled = { ...version("1.0", "active"), version: "" };
    const props = propsFor(unlabelled, workflow(unlabelled));
    renderAction(WorkflowVersionRetireAction, props);

    await user.click(screen.getByRole("button", { name: "Retire" }));
    const dialog = await screen.findByRole("dialog", { name: `Retire version ${unlabelled.name}?` });
    await user.click(within(dialog).getByRole("button", { name: "Retire" }));

    expect(await screen.findByText(`Version ${unlabelled.name} is retired, and Standard review has no active version`)).toBeInTheDocument();
  });

  it("is offered for the active version only", () => {
    for (const lifecycle of [ "draft", "trial", "retired", null ] as (Lifecycle | null)[]) {
      const target = version("1.0", lifecycle);
      const { unmount } = renderAction(WorkflowVersionRetireAction, propsFor(target, workflow(target)));

      expect(screen.queryByRole("button", { name: "Retire" })).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe("the properties action", () => {
  it("saves a draft's description, and has the page read it again", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const props = propsFor({ ...version("2.0", "draft"), description: "Old" }, workflow());
    renderAction(WorkflowVersionPropertiesAction, props);

    await user.click(screen.getByRole("button", { name: "Edit properties" }));
    const dialog = await screen.findByRole("dialog", { name: "Version 2.0 properties" });
    const field = within(dialog).getByRole("textbox", { name: "Description" });
    await user.clear(field);
    await user.type(field, " Adds a second reviewer ");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const save = fetchMock.mock.calls.find(call => call[1]?.method === "POST");
    expect(save?.[0]).toBe("/Workflows/review/2-0.saveProperties.json");
    expect(Object.fromEntries((save?.[1]?.body as URLSearchParams).entries())).toEqual({
      description: "Adds a second reviewer",
    });
    expect(props.reload).toHaveBeenCalled();
  });

  it("can be cancelled without saving anything", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    renderAction(WorkflowVersionPropertiesAction, propsFor(version("2.0", "draft"), workflow()));

    await user.click(screen.getByRole("button", { name: "Edit properties" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toEqual([]);
  });
});

describe("the draft-from action", () => {
  it("suggests the next whole number as the draft's label", async () => {
    const user = userEvent.setup();
    const active = version("2.1", "active");
    renderAction(WorkflowVersionDraftAction, propsFor(active, workflow(version("1.0", "retired"), active)));

    await user.click(screen.getByRole("button", { name: "New draft from this" }));
    const dialog = await screen.findByRole("dialog", { name: /New draft from version 2.1/ });

    expect(within(dialog).getByRole("textbox", { name: /Version/ })).toHaveValue("3.0");
  });

  it("copies an active version into a new draft and opens it", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine("/Workflows/review/2-0");
    const active = version("1.0", "active");
    const props = propsFor(active, workflow(active));
    renderAction(WorkflowVersionDraftAction, props);

    await user.click(screen.getByRole("button", { name: "New draft from this" }));
    const dialog = await screen.findByRole("dialog", { name: /New draft from version 1.0/ });
    await user.clear(within(dialog).getByRole("textbox", { name: /Version/ }));
    await user.type(within(dialog).getByRole("textbox", { name: /Version/ }), "2.0");
    await user.click(within(dialog).getByRole("button", { name: "Create draft" }));

    await waitFor(() => expect(props.reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/Workflows/review.createVersion.json",
      expect.objectContaining({ method: "POST" }));
    expect(await screen.findByText("went to /admin/workflows/Workflows/review/2-0")).toBeInTheDocument();
  });

  it("refuses a label the workflow already uses", async () => {
    const user = userEvent.setup();
    stubEngine();
    const active = version("1.0", "active");
    const retired = version("0.9", "retired");
    renderAction(WorkflowVersionDraftAction, propsFor(active, workflow(retired, active)));

    await user.click(screen.getByRole("button", { name: "New draft from this" }));
    const dialog = await screen.findByRole("dialog");
    await user.clear(within(dialog).getByRole("textbox", { name: /Version/ }));
    await user.type(within(dialog).getByRole("textbox", { name: /Version/ }), "0.9");

    expect(within(dialog).getByText("This workflow already has a version with that label")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Create draft" })).toBeDisabled();
  });

  it("can be abandoned without creating anything", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const active = version("1.0", "active");
    renderAction(WorkflowVersionDraftAction, propsFor(active, workflow(active)));
    await user.click(screen.getByRole("button", { name: "New draft from this" }));
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toEqual([]);
  });

  it("is offered on every version wherever the workflow takes a new one", () => {
    // Whatever the version is: one in no lifecycle has no other way forward, since every other action
    // refuses it, and a trial or a draft is branched from rather than changed where it stands
    for (const lifecycle of [ "draft", "trial", "active", "retired", null ] as (Lifecycle | null)[]) {
      const target = version("1.0", lifecycle);
      const { unmount } = renderAction(WorkflowVersionDraftAction, propsFor(target, workflow(target)));

      expect(screen.getByRole("button", { name: "New draft from this" })).toBeInTheDocument();
      unmount();
    }
  });

  it("is not offered where the workflow takes no new version", () => {
    const active = version("1.0", "active");

    renderAction(WorkflowVersionDraftAction, propsFor(active, { ...workflow(active), "@events": [ "save" ] }));

    expect(screen.queryByRole("button", { name: "New draft from this" })).not.toBeInTheDocument();
  });

  it("names a source version without a label by its node name", async () => {
    const user = userEvent.setup();
    stubEngine();
    const unlabelled = { ...version("1.0", "active"), version: "" };

    renderAction(WorkflowVersionDraftAction, propsFor(unlabelled, workflow(unlabelled)));
    await user.click(screen.getByRole("button", { name: "New draft from this" }));

    expect(await screen.findByRole("dialog", { name: `New draft from version ${unlabelled.name}` }))
      .toBeInTheDocument();
  });

  it("keeps the dialog open and says why when the copy is refused", async () => {
    // The label is the one thing the user can still change, so the refusal belongs beside the field
    // rather than replacing the dialog it was typed into
    const user = userEvent.setup();
    stubRefusingFetch(409, "A version with that label already exists");
    const active = version("1.0", "active");
    const props = propsFor(active, workflow(active));
    renderAction(WorkflowVersionDraftAction, props);

    await user.click(screen.getByRole("button", { name: "New draft from this" }));
    const dialog = await screen.findByRole("dialog");
    await user.clear(within(dialog).getByRole("textbox", { name: /Version/ }));
    await user.type(within(dialog).getByRole("textbox", { name: /Version/ }), "2.0");
    await user.click(within(dialog).getByRole("button", { name: "Create draft" }));

    expect(await within(dialog).findByText("A version with that label already exists")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(props.reload).not.toHaveBeenCalled();
  });

  it("can be dismissed with the dialog's close button", async () => {
    const user = userEvent.setup();
    const fetchMock = stubEngine();
    const active = version("1.0", "active");
    renderAction(WorkflowVersionDraftAction, propsFor(active, workflow(active)));
    await user.click(screen.getByRole("button", { name: "New draft from this" }));
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "close" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toEqual([]);
  });
});
