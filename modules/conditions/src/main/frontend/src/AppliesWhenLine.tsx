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

import AltRouteOutlinedIcon from "@mui/icons-material/AltRouteOutlined";

import EditableLine from "@iap/frontend-commons/components/EditableLine";

interface AppliesWhenLineProps {
  children: string;
  // Opens the condition for editing, where it can be changed. The line is then a button.
  onEdit?: () => void;
}

// The line saying when something applies, shown where it is listed and in the dialog editing its condition
function AppliesWhenLine({ children, onEdit }: AppliesWhenLineProps) {
  return (
    <EditableLine Icon={AltRouteOutlinedIcon} accent="condition.main" surface="condition.surface"
      editLabel="Change when it applies" onEdit={onEdit}>
      {children}
    </EditableLine>
  );
}

export default AppliesWhenLine;
