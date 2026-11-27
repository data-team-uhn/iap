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

import type { ComponentProps } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import DeleteItem from "@iap/deletion/DeleteItem";
import { appTheme } from "@iap/frontend-commons/appTheme";
import { jsonResponse, sentRequests, stubFetch, type FetchAnswer } from "@iap/frontend-commons/fetch.fixture";
import { ReLoginContext } from "@iap/frontend-commons/reLogin";

const PATH = "/content/victim";
const DRY_RUN = `GET ${PATH}.deletion.json`;
const DELETE = `POST ${PATH}.delete.json`;

// The engine's answer to an event it carried out
const completed = () => jsonResponse({ status: "completed" });

const dryRun = (extra: Record<string, unknown> = {}) => jsonResponse({
  "status.code": 200,
  status: "dryRun",
  executable: true,
  items: [ PATH ],
  removedLinks: [],
  ...extra
});

const referenced = {
  executable: false,
  "status.message": "This item is referenced by 2 submissions (S-1, S-2).",
  referrers: [ { type: "sub:Submission", label: "submission", count: 2, names: [ "S-1", "S-2" ] } ],
  inaccessibleReferrers: 0
};

const vetoed = {
  executable: false,
  "status.message": "This resource is protected from deletion",
  vetoes: [ { vetoer: "undeletable", path: PATH, reason: "This resource is protected from deletion" } ]
};

// Answers each request with the next response, and the last one from then on
const inTurn = (...responses: Response[]): FetchAnswer => {
  let next = 0;
  return () => responses[Math.min(next++, responses.length - 1)].clone();
};

const sent = (route: string) => sentRequests().filter(request => `${request.method} ${request.url}` === route);

const renderButton = (props: Partial<ComponentProps<typeof DeleteItem>> = {}) => render(
  <ThemeProvider theme={appTheme} defaultMode="light">
    <DeleteItem path={PATH} type="submission" {...props} />
  </ThemeProvider>
);

const renderSigningIn = (signIn: () => Promise<boolean>, onDeleted = vi.fn()) => render(
  <ThemeProvider theme={appTheme} defaultMode="light">
    <ReLoginContext value={signIn}>
      <DeleteItem path={PATH} type="submission" onDeleted={onDeleted} />
    </ReLoginContext>
  </ThemeProvider>
);

/** Open the dialog and wait for the dry run to have been rendered. */
const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Delete submission" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument());
};

describe("DeleteItem", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => { /* failures are logged, and asserted on screen */ });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("asks what the deletion would do before asking the user to confirm", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun() });
    renderButton({ name: "My submission" });

    await openDialog(user);

    // The preview only reads, so nothing has been deleted merely by opening the dialog
    expect(sent(DRY_RUN)).toHaveLength(1);
    expect(sent(DELETE)).toHaveLength(0);
    expect(screen.getByText(/You are about to delete submission "My submission"/)).toBeInTheDocument();
    expect(screen.getByText(/moved to the archive/)).toBeInTheDocument();
  });

  it("names the resource after the last path segment when no name is given", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun() });
    renderButton();

    await openDialog(user);

    expect(screen.getByText(/submission "victim"/)).toBeInTheDocument();
  });

  it("sends the delete event on confirmation, then says it is done", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun(), [DELETE]: completed() });
    const onDeleted = vi.fn();
    renderButton({ onDeleted });

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(sent(DELETE)).toHaveLength(1);
  });

  it("states what refers to the resource and offers no deletion", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun(referenced) });
    renderButton();

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("referenced by 2 submissions");
    expect(screen.getByRole("heading", { name: "Cannot delete this submission" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
  });

  it("states a veto and offers no way to override it", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun(vetoed) });
    renderButton();

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByText("This resource is protected from deletion")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cannot delete this submission" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("follows the server's verdict on whether anything blocks the deletion", async () => {
    const user = userEvent.setup();
    // A block the dialog has no words for, such as one a newer server adds
    stubFetch({ [DRY_RUN]: dryRun({ executable: false, "status.message": "Something else blocks it." }) });
    renderButton();

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByRole("heading", { name: "Cannot delete this submission" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
  });

  it("keeps the dialog open when the answer changed since the preview", async () => {
    const user = userEvent.setup();
    stubFetch({
      [DRY_RUN]: inTurn(dryRun(), dryRun(referenced)),
      [DELETE]: jsonResponse({ error: "This item is referenced by 2 submissions (S-1, S-2)." }, 409),
    });
    const onDeleted = vi.fn();
    renderButton({ onDeleted });

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    // Something started referring to it between the preview and the deletion: the user is asked
    // again, with the new answer, instead of being told it simply failed
    expect(await screen.findByRole("alert")).toHaveTextContent("referenced by 2 submissions");
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("gives the engine's reason for a refusal a new preview does not explain", async () => {
    const user = userEvent.setup();
    stubFetch({
      [DRY_RUN]: dryRun(),
      [DELETE]: jsonResponse({ error: "Nothing accepts the event delete on /content/victim" }, 409),
    });
    renderButton();

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(/could not be deleted\. Nothing accepts the event delete/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(sent(DELETE)).toHaveLength(1);
  });

  it("treats a resource that is already gone as deleted", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: jsonResponse({ "status.code": 404, status: "missing" }, 404) });
    const onDeleted = vi.fn();
    renderButton({ onDeleted });

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument());
    expect(sent(DELETE)).toHaveLength(0);
  });

  it("reports a resource that cannot be deleted at all, offering no deletion", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: jsonResponse({ "status.code": 400, status: "invalid",
      "status.message": "Archived content is purged, not deleted" }, 400) });
    renderButton();

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByText(/could not be deleted\. Archived content is purged/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("reports a preview that could not be fetched, offering no deletion", async () => {
    const user = userEvent.setup();
    // What fetch rejects with when the request never completes
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    renderButton();

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByText(/could not be deleted\. The server could not be reached/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("reports a refusal it cannot act on", async () => {
    const user = userEvent.setup();
    stubFetch({
      [DRY_RUN]: dryRun(),
      [DELETE]: jsonResponse({ error: "You are not allowed to delete this submission" }, 403),
    });
    const onDeleted = vi.fn();
    renderButton({ onDeleted });

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(/not allowed to delete/)).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("cannot be closed while the deletion is under way", async () => {
    const user = userEvent.setup();
    let answer: (response: Response) => void = () => { /* replaced once the event is sent */ };
    stubFetch({ [DRY_RUN]: dryRun(), [DELETE]: () => new Promise<Response>(resolve => { answer = resolve; }) });
    const onClose = vi.fn();
    renderButton({ onClose });

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    answer(completed());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  // The session expires while the dialog is open, the user signs back in, and the deletion goes
  // through. reLogin.test.tsx covers the sign-in itself.
  it("recovers a deletion from a session that expired while it was being confirmed", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun(), [DELETE]: inTurn(new Response(null, { status: 401 }), completed()) });
    const signIn = vi.fn().mockResolvedValue(true);
    const onDeleted = vi.fn();
    renderSigningIn(signIn, onDeleted);

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(signIn).toHaveBeenCalled();
    // The event was re-sent, not merely retried by the user
    expect(sent(DELETE)).toHaveLength(2);
  });

  // The same expiry, but the user dismisses the sign-in
  it("asks the user to sign in when a deletion is abandoned at the sign-in prompt", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun(), [DELETE]: new Response(null, { status: 401 }) });
    renderSigningIn(vi.fn().mockResolvedValue(false));

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(/could not be deleted\. Your session has expired/)).toBeInTheDocument();
    expect(screen.queryByText(/could not be reached/)).not.toBeInTheDocument();
  });

  // The dry run fails the same way, and says so in the same words. A confirmation would offer a
  // Delete button that cannot succeed.
  it("does not offer a confirmation when the session is already gone", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: new Response(null, { status: 401 }) });
    renderSigningIn(vi.fn().mockResolvedValue(false));

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByText(/could not be deleted\. Your session has expired/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("reports a deletion that could not be sent", async () => {
    const user = userEvent.setup();
    stubFetch({
      [DRY_RUN]: dryRun(),
      // What fetch rejects with when the request never completes
      [DELETE]: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    renderButton();

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(/could not be reached/)).toBeInTheDocument();
  });

  it("says the deletion can be undone, and counts what goes with it", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun({
      items: [ PATH, "/content/other" ],
      removedLinks: [ "/content/holder/link:links/link0" ]
    }) });
    renderButton();

    await openDialog(user);

    expect(screen.getByText(/moved to the archive, and can be restored/)).toBeInTheDocument();
    expect(screen.getByText(/removes 2 items in total/)).toBeInTheDocument();
    expect(screen.getByText("1 link to it will be removed.")).toBeInTheDocument();
  });

  it("closes without deleting on cancel", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun() });
    const onClose = vi.fn();
    renderButton({ onClose });

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(sent(DELETE)).toHaveLength(0);
  });

  it("renders as a labelled button when asked to", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun() });
    renderButton({ variant: "extended", label: "Remove this", size: "small" });

    await user.click(screen.getByRole("button", { name: "Remove this" }));

    expect(await screen.findByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("does nothing while disabled", () => {
    stubFetch({ [DRY_RUN]: dryRun() });
    renderButton({ disabled: true });

    expect(screen.getByRole("button", { name: "Delete submission" })).toBeDisabled();
    expect(sent(DRY_RUN)).toHaveLength(0);
  });

  it("falls back to calling the resource an item when given no type", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun() });
    render(
      <ThemeProvider theme={appTheme} defaultMode="light">
        <DeleteItem path={PATH} />
      </ThemeProvider>
    );

    await user.click(screen.getByRole("button", { name: "Delete item" }));

    expect(await screen.findByRole("heading", { name: "Delete this item?" })).toBeInTheDocument();
    expect(screen.getByText(/You are about to delete "victim"/)).toBeInTheDocument();
  });

  it("renders as a plain text button, and as a small icon", () => {
    stubFetch({ [DRY_RUN]: dryRun() });
    const { unmount } = renderButton({ variant: "text" });
    expect(screen.getByRole("button", { name: "Delete submission" })).toBeInTheDocument();
    unmount();

    renderButton({ size: "small" });
    expect(screen.getByRole("button", { name: "Delete submission" })).toBeInTheDocument();
  });

  // Those referrers are hidden by access control or archived, so they are only counted
  it("offers no deletion when some referring resources are out of the user's reach", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun({
      ...referenced,
      "status.message": "This item is referenced by 2 submissions (S-1, S-2) and 1 other item you cannot see.",
      inaccessibleReferrers: 1
    }) });
    renderButton();

    await user.click(screen.getByRole("button", { name: "Delete submission" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("1 other item you cannot see");
    expect(screen.getByRole("heading", { name: "Cannot delete this submission" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("pluralizes the links it reports", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun({
      removedLinks: [ "/content/a/link:links/link0", "/content/b/link:links/link0" ]
    }) });
    renderButton();

    await openDialog(user);

    expect(screen.getByText("2 links to it will be removed.")).toBeInTheDocument();
  });

  it("explains a wordless failure, and lets the explanation be dismissed", async () => {
    const user = userEvent.setup();
    stubFetch({ [DRY_RUN]: dryRun(), [DELETE]: new Response(null, { status: 400 }) });
    renderButton();

    await openDialog(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(/^The submission could not be deleted\./)).toBeInTheDocument();
    // The shared ErrorDialog's close button is an unlabelled icon, so it is reached through the dialog
    await user.click(within(screen.getByRole("dialog", { name: "Error" })).getByRole("button"));
    await waitFor(() =>
      expect(screen.queryByText(/^The submission could not be deleted\./)).not.toBeInTheDocument());
  });
});
