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

import { Chip } from "@mui/material";

// A group of people, such as a reviewer group, small: the reader's own filled navy, another on a quiet grey tint, as
// the app names groups everywhere
export default function GroupChip({ label, mine = false }: { label: string; mine?: boolean }) {
  return mine
    ? <Chip size="small" color="primary" label={label} sx={{ height: 18, fontSize: "0.7rem", "& .MuiChip-label": { px: 0.75 } }} />
    : (
      <Chip
        size="small" label={label}
        sx={{ height: 18, fontSize: "0.7rem", color: "text.secondary", bgcolor: "action.selected",
          "& .MuiChip-label": { px: 0.75 } }}
      />
    );
}
