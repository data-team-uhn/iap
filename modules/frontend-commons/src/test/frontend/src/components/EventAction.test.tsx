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
import { MemoryRouter } from "react-router";

import {
  ActionIcon, ActionsDisabledContext, EventAction, EventButton,
} from "@iap/frontend-commons/components/EventAction";
import { NoticeProvider } from "@iap/frontend-commons/components/NoticeSnackbar";
import { jsonResponse, stubFetch } from "@iap/frontend-commons/fetch.fixture";

afterEach(() => vi.unstubAllGlobals());

// Answers every event as completed, or as refused with the given reason
const serve = (refusal?: string) => stubFetch(() => refusal
  ? jsonResponse({ error: refusal }, 409)
  : jsonResponse({ status: "completed" }));

const renderAction = (params?: Record<string, string>) => {
  const reload = vi.fn();
  render(
    <EventAction
      path="/Workflows/review"
      reload={reload}
      icon={<span />}
      label="Retire"
      event="retire"
      params={params}
      title="Retire Review"
      explanation="No new reviews will start."
      done="Review is retired"
    />,
    { wrapper: NoticeProvider },
  );
  return reload;
};

const openConfirmation = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Retire" }));
  return screen.findByRole("dialog");
};

describe("EventButton", () => {
  it("shows its name, and sends the event once confirmed", async () => {
    const fetch = serve();
    const reload = vi.fn();
    render(<EventButton path="/Workflows/review" reload={reload} label="Retire" event="retire" title="Retire Review"
      explanation="No new reviews will start." />, { wrapper: NoticeProvider });

    expect(screen.getByText("Retire")).toBeInTheDocument();
    const dialog = await openConfirmation();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Retire" }));

    await waitFor(() => { expect(reload).toHaveBeenCalled(); });
    expect(fetch).toHaveBeenCalledWith("/Workflows/review.retire.json", expect.objectContaining({ method: "POST" }));
  });
});

describe("EventAction", () => {
  it("asks before it sends anything", async () => {
    const fetch = serve();
    renderAction();

    const dialog = await openConfirmation();

    expect(within(dialog).getByRole("heading", { name: "Retire Review" })).toBeInTheDocument();
    expect(within(dialog).getByText("No new reviews will start.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends the event once confirmed, then says so and reloads", async () => {
    const fetch = serve();
    const reload = renderAction();

    fireEvent.click(within(await openConfirmation()).getByRole("button", { name: "Retire" }));

    await waitFor(() => { expect(reload).toHaveBeenCalled(); });
    expect(fetch).toHaveBeenCalledWith("/Workflows/review.retire.json", expect.objectContaining({ method: "POST" }));
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Review is retired");
    expect(notice).toHaveClass("MuiAlert-colorSuccess");
    await waitFor(() => { expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); });
  });

  it("sends what the event says besides its name", async () => {
    const fetch = serve();
    renderAction({ reason: "Replaced" });

    fireEvent.click(within(await openConfirmation()).getByRole("button", { name: "Retire" }));

    await waitFor(() => { expect(fetch).toHaveBeenCalled(); });
    const [ url, init ] = fetch.mock.calls[0];
    expect(url).toBe("/Workflows/review.retire.json");
    expect(new URLSearchParams(init?.body as URLSearchParams).get("reason")).toBe("Replaced");
  });

  it("shows the engine's refusal and leaves the page as it was", async () => {
    serve("Not while reviews are open");
    const reload = renderAction();

    const dialog = await openConfirmation();
    fireEvent.click(within(dialog).getByRole("button", { name: "Retire" }));

    expect(await within(dialog).findByText("Not while reviews are open")).toBeInTheDocument();
    expect(screen.queryByText("Review is retired")).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("sends nothing when the confirmation is cancelled", async () => {
    const fetch = serve();
    renderAction();

    fireEvent.click(within(await openConfirmation()).getByRole("button", { name: "Cancel" }));

    await waitFor(() => { expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("ActionIcon", () => {
  it("is a button named by its tooltip", async () => {
    const onClick = vi.fn();
    render(<ActionIcon label="Rename" icon={<span />} onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Rename" });

    fireEvent.mouseOver(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Rename");

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalled();
  });

  it("shows its tooltip while disabled, over what holds the button", async () => {
    render(<ActionIcon label="Zoom in" icon={<span />} disabled />);
    const button = screen.getByRole("button", { name: "Zoom in" });
    expect(button).toBeDisabled();

    // A disabled button gets no pointer events, so the pointer reaches the element holding it
    fireEvent.mouseOver(button.closest("span") as HTMLElement);

    expect(await screen.findByRole("tooltip")).toHaveTextContent("Zoom in");
  });

  it("is a small button unless asked otherwise, and sits on an edge when asked", () => {
    const { rerender } = render(<ActionIcon label="Close" icon={<span />} />);
    expect(screen.getByRole("button", { name: "Close" })).toHaveClass("MuiIconButton-sizeSmall");

    rerender(<ActionIcon label="Close" icon={<span />} size="medium" edge="end" />);

    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveClass("MuiIconButton-sizeMedium");
    expect(button).toHaveClass("MuiIconButton-edgeEnd");
  });

  it("is a link when the action only goes somewhere", () => {
    render(<MemoryRouter><ActionIcon label="Edit" icon={<span />} to="/admin/workflows/review/v2" /></MemoryRouter>);

    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/admin/workflows/review/v2");
  });

  it("does not present a link to a page above the current one as the current page", () => {
    render(
      <MemoryRouter initialEntries={[ "/admin/workflows" ]}><ActionIcon label="Back" icon={null} to="/admin" /></MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Back" })).not.toHaveAttribute("aria-current");
  });

  it("is disabled inside a context that disables actions", () => {
    render(
      <ActionsDisabledContext value>
        <ActionIcon label="Retire" icon={<span />} onClick={vi.fn()} />
      </ActionsDisabledContext>
    );

    expect(screen.getByRole("button", { name: "Retire" })).toBeDisabled();
  });
});
