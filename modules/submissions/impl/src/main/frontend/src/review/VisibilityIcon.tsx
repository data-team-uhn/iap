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

import GroupOutlined from "@mui/icons-material/GroupOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import PeopleAltOutlined from "@mui/icons-material/PeopleAltOutlined";

import type { VisibilityLevel } from "./commentVisibility";
import type { SvgIconProps } from "@mui/material";

// PRETOTYPE. Who reads a comment, as an icon: a lock for its writer alone, their group, the reviewers picked, or all
const ICONS = { private: LockOutlined, group: GroupOutlined, people: PeopleAltOutlined, reviewers: GroupsOutlined };

export default function VisibilityIcon({ level, ...props }: { level: VisibilityLevel } & SvgIconProps) {
  const Icon = ICONS[level];
  return <Icon {...props} />;
}
