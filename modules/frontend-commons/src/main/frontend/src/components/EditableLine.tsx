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

import { useId, type ComponentType } from "react";

import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { ButtonBase, Stack, Typography, type SvgIconProps } from "@mui/material";

import { TOUCH_TARGET } from "../touchTarget";

interface EditableLineProps {
  children: string;
  Icon: ComponentType<SvgIconProps>;
  // The theme's colours for the icons, and behind the line, such as "condition.main" and "condition.surface"
  accent: string;
  surface: string;
  // What pressing the line does, such as "Change when it applies"
  editLabel: string;
  // Opens what the line says for editing, where it can be changed. The line is then a button.
  onEdit?: () => void;
}

const LINE_STYLE = {
  alignItems: "flex-start", alignSelf: "flex-start", borderRadius: 1, px: 1, py: 0.5, gap: 0.75, textAlign: "start",
} as const;

// One line saying something about what it is listed under, marked by an icon, and pressed to change it
function EditableLine({ children, Icon, accent, surface, editLabel, onEdit }: EditableLineProps) {
  const id = useId();
  const style = { ...LINE_STYLE, bgcolor: surface };
  const iconStyle = { color: accent, mt: 0.25 };
  const content = (
    <>
      <Icon fontSize="small" sx={iconStyle} />
      <Typography id={id} variant="body2" sx={{ overflowWrap: "anywhere" }}>{children}</Typography>
    </>
  );
  if (!onEdit) {
    return <Stack direction="row" sx={style}>{content}</Stack>;
  }
  return (
    <ButtonBase aria-label={editLabel} aria-describedby={id} onClick={onEdit}
      sx={{ ...style, ...TOUCH_TARGET,
        "&:hover, &.Mui-focusVisible": { outline: "1px solid", outlineColor: accent } }}>
      {content}
      <EditOutlinedIcon fontSize="small" sx={iconStyle} />
    </ButtonBase>
  );
}

export default EditableLine;
