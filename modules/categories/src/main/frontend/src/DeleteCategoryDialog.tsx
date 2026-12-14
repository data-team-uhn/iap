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

import { useState } from "react";

import { Alert, DialogContentText } from "@mui/material";

import ConfirmActionDialog from "@iap/frontend-commons/components/ConfirmActionDialog";
import { isRefusal } from "@iap/frontend-commons/requestFailure";
import { offers } from "@iap/frontend-commons/workflowEvents";

import { RETIREMENT_EFFECT } from "./RetireCategoryDialog";
import { DeletionRefusedError } from "./useCategoryTree";

import type { CategoryNode } from "./categoryModel";

interface DeleteCategoryDialogProps {
  node: CategoryNode;
  onClose: () => void;
  // Deletes the category; a rejection keeps the dialog open and displays the error.
  onDelete: (node: CategoryNode) => Promise<void>;
  // Retires the category instead, offered when the deletion is refused.
  onRetire: (node: CategoryNode) => Promise<void>;
}

// Whether trying again would fail the same way: a refused deletion, or a refused retirement.
const isFinal = (error: unknown): boolean => error instanceof DeletionRefusedError || isRefusal(error);

// Asks before deleting a category. If the server refuses, because something references the
// category or a deletion guard objected, the dialog shows the server's reason. It offers to retire
// the category instead, when the category can be retired.
function DeleteCategoryDialog({ node, onClose, onDelete, onRetire }: DeleteCategoryDialogProps) {
  const [ refusal, setRefusal ] = useState<string>();

  // A refused deletion turns the dialog into the offer to retire, rather than being reported as a
  // failure. A category that cannot be retired, such as one already retired, gets the refusal alone.
  const takeRefusalAsAnOffer = (error: unknown): boolean => {
    if (error instanceof DeletionRefusedError && offers(node, "retire")) {
      setRefusal(error.message);
      return true;
    }
    return false;
  };

  return (
    <ConfirmActionDialog
      title={`Delete ${node.label}?`}
      confirmLabel={refusal ? "Retire instead" : "Delete"}
      confirmColor={refusal ? "warning" : "error"}
      onConfirm={refusal ? () => onRetire(node) : () => onDelete(node)}
      // Only a deletion can be refused, and a failed retirement is reported as a failure
      interceptFailure={refusal ? undefined : takeRefusalAsAnOffer}
      isFinal={isFinal}
      onClose={onClose}
    >
      { refusal
        ? (
          <Alert severity="warning">
            {refusal} It can be retired instead. {RETIREMENT_EFFECT}
          </Alert>
        )
        : (
          <DialogContentText>
            The category &quot;{node.label}&quot; will be removed. It is kept in the archive, where an
            administrator can restore it.
          </DialogContentText>
        )}
    </ConfirmActionDialog>
  );
}

export default DeleteCategoryDialog;
