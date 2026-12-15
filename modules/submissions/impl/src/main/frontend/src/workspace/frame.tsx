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

import { type ReactNode, useEffect, useState } from "react";

import KeyboardDoubleArrowLeftIcon from "@mui/icons-material/KeyboardDoubleArrowLeftOutlined";
import KeyboardDoubleArrowRightIcon from "@mui/icons-material/KeyboardDoubleArrowRightOutlined";
import { Box, ButtonBase, IconButton, Paper, Stack, Tab, Tabs, Tooltip } from "@mui/material";

import { fadeEdges, useScrollEdges } from "@iap/frontend-commons/useScrollEdges";

// The frame of the workspace: what scrolls on its own in it, and the panel beside the page, behind its tabs

// Content that scrolls on its own, faded where there is more. Each time `follow` changes, the entry it names,
// by a `data-note` or as the selected one of a list, is brought into view.
export function ScrollingPanel({ follow, children }: { follow?: string; children: ReactNode }) {
  const [ body, setBody ] = useState<HTMLDivElement | null>(null);
  const edges = useScrollEdges(body);
  useEffect(() => {
    if (follow !== undefined) {
      body?.querySelector(`[data-note="${CSS.escape(follow)}"], .Mui-selected`)?.scrollIntoView({ block: "nearest" });
    }
  }, [ body, follow ]);
  return (
    <Box ref={setBody} sx={{ flex: 1, minHeight: 0, overflowY: "auto", maskImage: fadeEdges(edges) }}>
      {children}
    </Box>
  );
}

export interface PanelTab {
  value: string;
  label: string;
  // Shown after the label, such as how many notes there are
  count?: number;
}

interface PanelTabsProps {
  label: string;
  tabs: PanelTab[];
  value: string;
  onChange: (value: string) => void;
}

// The tabs over a panel, the one shown running into what it heads
export function PanelTabs({ label, tabs, value, onChange }: PanelTabsProps) {
  return (
    <Tabs
      value={value}
      onChange={(_event, next: string) => onChange(next)}
      variant="fullWidth"
      aria-label={label}
      sx={{
        minHeight: 40,
        flex: 1,
        minWidth: 0,
        "& .MuiTabs-indicator": { top: 0, bottom: "auto", height: 3 },
        "& .MuiTab-root": { minHeight: 40, py: 0.5, px: 1, textTransform: "none", borderBottom: 1, borderColor: "divider" },
        "& .MuiTab-root.Mui-selected": { fontWeight: "fontWeightBold", borderColor: "transparent" },
      }}
    >
      {tabs.map(tab => (
        <Tab
          key={tab.value}
          value={tab.value}
          label={(
            <span>
              {tab.label}
              {tab.count
                ? <Box component="span" sx={{ ml: 0.75, color: "text.secondary" }}>{tab.count}</Box>
                : null}
            </span>
          )}
        />
      ))}
    </Tabs>
  );
}

// The panel beside the page. Folded away, it leaves a strip naming its tabs, each opening it again.
export function SidePanel({ open, onOpenChange, children, ...tabs }: PanelTabsProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  if (!open) {
    return (
      <Paper
        sx={{
          width: 48, flexShrink: 0, py: 1, bgcolor: "background.tinted", display: "flex", flexDirection: "column",
          alignItems: "center", gap: 1,
        }}
      >
        <Tooltip title="Show this panel" placement="left">
          <IconButton size="small" aria-label="Show this panel" onClick={() => onOpenChange(true)}>
            <KeyboardDoubleArrowLeftIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        {tabs.tabs.map(tab => (
          <ButtonBase
            key={tab.value}
            aria-label={`Show ${tab.label}`}
            onClick={() => {
              tabs.onChange(tab.value);
              onOpenChange(true);
            }}
            sx={{ writingMode: "vertical-rl", typography: "caption", color: "text.secondary", p: 0.5, borderRadius: 1 }}
          >
            {tab.label}
          </ButtonBase>
        ))}
      </Paper>
    );
  }
  return (
    <Paper
      component="aside"
      aria-label={tabs.label}
      data-tour="side"
      sx={{
        width: { md: 320, lg: 380 }, flexShrink: 0, display: "flex", flexDirection: "column", overflow: "hidden",
        bgcolor: "background.tinted",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", flexShrink: 0 }}>
        <Tooltip title="Hide this panel">
          <IconButton size="small" aria-label="Hide this panel" onClick={() => onOpenChange(false)} sx={{ mx: 0.5 }}>
            <KeyboardDoubleArrowRightIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <PanelTabs {...tabs} />
      </Stack>
      {children}
    </Paper>
  );
}
