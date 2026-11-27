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

import type { CategoryNode } from "@iap/categories/categoryModel";
import DeleteCategoryDialog from "@iap/categories/DeleteCategoryDialog";
import { RequestError } from "@iap/frontend-commons/requestFailure";

const node: CategoryNode = {
  name: "Paper",
  path: "/Categories/Paper",
  label: "Paper submissions",
  retired: false,
  retiredHere: false,
  "@events": [ "retire" ],
  children: [],
};

// The same category, retired: its workflows no longer accept retiring it
const retired: CategoryNode = { ...node, retired: true, retiredHere: true, "@events": [ "activate" ] };

// The deletion endpoint's reason for a refusal.
const REFUSAL = "This item is referenced in 2 submissions (S-1, S-2).";

const renderDialog = ({
  target = node,
  onDelete = vi.fn().mockResolvedValue(undefined),
  onRetire = vi.fn().mockResolvedValue(undefined),
  onClose = vi.fn(),
} = {}) => {
  render(<DeleteCategoryDialog node={target} onClose={onClose} onDelete={onDelete} onRetire={onRetire} />);
  return { onDelete, onRetire, onClose };
};

describe("DeleteCategoryDialog", () => {
  it("names the category and says where it goes", () => {
    renderDialog();

    expect(screen.getByRole("heading", { name: "Delete Paper submissions?" })).toBeInTheDocument();
    expect(screen.getByText(/kept in the archive/)).toBeInTheDocument();
  });

  it("deletes the category and closes", async () => {
    const { onDelete, onClose } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => { expect(onDelete).toHaveBeenCalledWith(node); });
    await waitFor(() => { expect(onClose).toHaveBeenCalled(); });
  });

  it("closes without deleting anything when cancelled", () => {
    const { onDelete, onClose } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("states the server's reason and offers to retire instead when a deletion is refused", async () => {
    const onDelete = vi.fn().mockRejectedValue(new RequestError(409, REFUSAL));
    const { onRetire, onClose } = renderDialog({ onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    // The engine's own reason
    expect(await screen.findByText(/referenced in 2 submissions \(S-1, S-2\)/)).toBeInTheDocument();
    // Retiring explained in the retirement dialog's words
    expect(screen.getByText(/Existing submissions stay in this category and keep working/))
      .toBeInTheDocument();
    // No more Delete, and the dialog stays open
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retire instead" }));

    await waitFor(() => { expect(onRetire).toHaveBeenCalledWith(node); });
    await waitFor(() => { expect(onClose).toHaveBeenCalled(); });
  });

  it("states a refusal alone for a category that cannot be retired", async () => {
    const onDelete = vi.fn().mockRejectedValue(new RequestError(409, REFUSAL));
    renderDialog({ target: retired, onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retire instead" })).not.toBeInTheDocument();
    // Deleting again would be refused again
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("does not offer a refused retirement again", async () => {
    const onDelete = vi.fn().mockRejectedValue(new RequestError(409, REFUSAL));
    const onRetire = vi.fn().mockRejectedValue(new RequestError(409, "Someone retired it meanwhile."));
    renderDialog({ onDelete, onRetire });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retire instead" }));

    expect(await screen.findByText("Someone retired it meanwhile.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retire instead" })).toBeDisabled();
  });

  it("reports a deletion the user may not make as a failure, offering nothing else", async () => {
    const onDelete = vi.fn().mockRejectedValue(new RequestError(403, "You may not delete this"));
    renderDialog({ onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("You may not delete this")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retire instead" })).not.toBeInTheDocument();
  });

  it("reports a deletion that failed for some other reason, and stays open", async () => {
    const onDelete = vi.fn().mockRejectedValue(new Error("HTTP 500"));
    const { onClose } = renderDialog({ onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("HTTP 500")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    // Still a deletion dialog, and ready to try again
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
  });

  it("reports a failure that was not an Error", async () => {
    const onDelete = vi.fn().mockRejectedValue("connection reset");
    renderDialog({ onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("connection reset")).toBeInTheDocument();
  });

  it("reports a failed retirement too", async () => {
    const onDelete = vi.fn().mockRejectedValue(new RequestError(409, REFUSAL));
    const onRetire = vi.fn().mockRejectedValue(new Error("HTTP 403"));
    renderDialog({ onDelete, onRetire });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retire instead" }));

    expect(await screen.findByText("HTTP 403")).toBeInTheDocument();
  });

  it("takes no second instruction while one is in flight", async () => {
    let finish: () => void = () => { /* replaced below */ };
    const onDelete = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const { onClose } = renderDialog({ onDelete });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => { expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled(); });
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    finish();
    await waitFor(() => { expect(onClose).toHaveBeenCalled(); });
  });
});
