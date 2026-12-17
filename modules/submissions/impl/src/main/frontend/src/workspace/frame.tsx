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
import { Box, ButtonBase, IconButton, Paper, Stack, Tab, Tabs, type Theme, Tooltip, Typography } from "@mui/material";

import SplitHandle from "@iap/frontend-commons/components/SplitHandle";
import { fadeEdges, useScrollEdges } from "@iap/frontend-commons/useScrollEdges";

// The frame of the workspace: the contents down the left, tinted, the part being read a tab of the white
// page beside them; the panel down the page's right edge, behind folder tabs, sized by dragging the line
// between them; and either side folded away to a strip that still says what it holds.

// How wide a panel folded to its strip is
const FOLDED_WIDTH = 48;

// Halfway between the panel's tint and the page's grey, for the tabs not shown
function getHalfwayTint(theme: Theme): string {
  const { background } = (theme.vars ?? theme).palette;
  return `color-mix(in srgb, ${background.tinted}, ${background.default})`;
}

// Content that scrolls on its own, faded where there is more. Each time `follow` changes, the entry it names,
// by a `data-note` or as the selected one of a list, is brought into view. Without a scrollbar, the fade
// alone says there is more, for a list whose selected entry must run into the page beside it.
export function ScrollingPanel({ follow, noScrollbar = false, children }: {
  follow?: string;
  noScrollbar?: boolean;
  children: ReactNode;
}) {
  const [ body, setBody ] = useState<HTMLDivElement | null>(null);
  const edges = useScrollEdges(body);
  useEffect(() => {
    if (follow !== undefined) {
      body?.querySelector(`[data-note="${CSS.escape(follow)}"], .Mui-selected`)?.scrollIntoView({ block: "nearest" });
    }
  }, [ body, follow ]);
  return (
    <Box
      ref={setBody}
      sx={{
        flex: 1, minHeight: 0, overflowY: "auto", maskImage: fadeEdges(edges),
        ...noScrollbar && { scrollbarWidth: "none" },
      }}
    >
      {children}
    </Box>
  );
}

// Folds a panel away: a double chevron, so that it is not taken for the single arrows that page through the parts
function FoldButton({ side, label, onClick }: { side: "left" | "right"; label: string; onClick: () => void }) {
  return (
    <Tooltip title={label} placement={side === "left" ? "right" : "left"} disableInteractive>
      <IconButton size="small" aria-label={label} onClick={onClick} sx={{ color: "text.secondary", flexShrink: 0 }}>
        {side === "left"
          ? <KeyboardDoubleArrowLeftIcon fontSize="small" />
          : <KeyboardDoubleArrowRightIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
  );
}

// The contents, open. On a wide screen they are part of the frame, tinted, and run into the page beside them.
// On a phone they are a block of their own above the page.
export function ContentsRail({ narrow, onFold, children }: {
  narrow: boolean;
  // Folding them away, on a wide screen
  onFold?: () => void;
  children: ReactNode;
}) {
  return (
    <Paper
      data-tour="contents"
      sx={{
        py: 0.5, width: { xs: "100%", md: 240 }, flexShrink: 0, overflow: "hidden",
        ...!narrow && { display: "flex", flexDirection: "column" },
        bgcolor: { md: "background.tinted" }, boxShadow: { md: "none" }, mr: { md: -1.5 },
        borderTopRightRadius: { md: 0 }, borderBottomRightRadius: { md: 0 }, borderRight: { md: "none" },
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "center", minHeight: 34, pl: 1.5, pr: 0.5, pt: 0.75, pb: 0.5, boxSizing: "content-box" }}
      >
        <Typography variant="panelTitle" sx={{ flex: 1 }}>Submission contents</Typography>
        {!narrow && onFold && <FoldButton side="left" label="Hide the contents" onClick={onFold} />}
      </Stack>
      {children}
    </Paper>
  );
}

// The contents, folded: a button bringing them back, and what they are, read upwards
export function FoldedContents({ onOpen }: { onOpen: () => void }) {
  return (
    <Paper
      data-tour="contents"
      elevation={0}
      sx={{
        width: FOLDED_WIDTH, py: 1, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center",
        gap: 1, bgcolor: "background.tinted",
      }}
    >
      <Tooltip title="Show the contents" placement="right" disableInteractive>
        <IconButton size="small" aria-label="Show the submission contents" onClick={onOpen}>
          <KeyboardDoubleArrowRightIcon />
        </IconButton>
      </Tooltip>
      <Typography
        variant="caption"
        sx={{ writingMode: "vertical-rl", transform: "rotate(180deg)", color: "text.secondary", whiteSpace: "nowrap" }}
      >
        Submission contents
      </Typography>
    </Paper>
  );
}

// The white page beside the contents, joined to them while they are open
export function WorkspacePage({ joined, children }: { joined: boolean; children: ReactNode }) {
  return (
    <Box sx={{ position: "relative", flex: 1, minWidth: 0, width: "100%", display: "flex" }}>
      <Paper
        data-tour="page"
        sx={{
          flex: 1, minWidth: 0, width: "100%", height: "100%", display: "flex", flexDirection: "column",
          overflow: "hidden",
          ...joined && { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: "none" },
        }}
      >
        {children}
      </Paper>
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

// Folder tabs: the one shown on the tint of what it heads, running into it, bold under a bar along its top;
// the others halfway between that tint and the page's grey, set back. On a phone, the one shown is white,
// as the page under it is.
export function PanelTabs({ label, tabs, value, onChange, narrow = false }: PanelTabsProps & { narrow?: boolean }) {
  return (
    <Tabs
      value={value}
      onChange={(_event, next: string) => onChange(next)}
      variant="fullWidth"
      aria-label={label}
      sx={(theme: Theme) => {
        // Where the panel and the tab shown meet a tab set back, as if they lay over it
        const shade = theme.alpha(theme.palette.common.black, 0.16);
        return {
          minHeight: 40, flexShrink: 0, bgcolor: getHalfwayTint(theme),
          "& .MuiTabs-indicator": { top: 0, bottom: "auto", height: 3 },
          "& .MuiTab-root": {
            minHeight: 40, py: 0.5, textTransform: "none", typography: "subtitle2", color: "text.secondary",
            borderBottom: 1, borderColor: "divider",
          },
          "& .MuiTab-root:not(.Mui-selected):first-of-type": {
            boxShadow: `inset 0 -5px 5px -5px ${shade}, inset -5px 0 5px -5px ${shade}`,
          },
          "& .MuiTab-root:not(.Mui-selected):last-of-type": {
            boxShadow: `inset 0 -5px 5px -5px ${shade}, inset 5px 0 5px -5px ${shade}`,
          },
          "& .MuiTab-root.Mui-selected": {
            bgcolor: narrow ? "background.paper" : "background.tinted", color: "primary.main",
            fontWeight: "fontWeightBold", borderBottomColor: "transparent",
          },
        };
      }}
    >
      {tabs.map(tab => (
        <Tab
          key={tab.value}
          value={tab.value}
          label={(
            <span>
              {tab.label}
              {tab.count === undefined
                ? null
                : <Box component="span" sx={{ ml: 0.75, color: "text.secondary" }}>{tab.count}</Box>}
            </span>
          )}
        />
      ))}
    </Tabs>
  );
}

// The panel down the page's right edge, inside the page: the line sizing it against the page, then the panel,
// tinted, under its tabs and the button folding it away
export function SidePanel({ width, onWidth, container, least, pageLeast, onReset, onFold, children, ...tabs }:
PanelTabsProps & {
  width: number;
  onWidth: (width: number) => void;
  // What the panel and the page share
  container: () => HTMLElement | null;
  least: number;
  // How narrow the page beside it may get
  pageLeast: number;
  onReset: () => void;
  onFold: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <SplitHandle
        width={width}
        onWidth={onWidth}
        container={container}
        min={least}
        reserve={pageLeast}
        label="Resize the panel beside the page"
        onReset={onReset}
      />
      <Box
        component="aside"
        aria-label={tabs.label}
        data-tour="side"
        sx={{
          width, flexShrink: 0, height: "100%", display: "flex", flexDirection: "column",
          bgcolor: "background.tinted",
        }}
      >
        <Stack direction="row" sx={{ pl: 0.5, bgcolor: getHalfwayTint, flexShrink: 0, alignItems: "center" }}>
          <FoldButton side="right" label="Hide this panel" onClick={onFold} />
          <Box sx={{ flex: 1, minWidth: 0 }}><PanelTabs {...tabs} /></Box>
        </Stack>
        {children}
      </Box>
    </>
  );
}

// The side panel, folded: a button bringing it back, and its tabs, read downwards, each opening it on that tab
export function FoldedSide({ tabs, value, onOpen }: {
  tabs: PanelTab[];
  value: string;
  onOpen: (tab: string) => void;
}) {
  return (
    <Paper
      elevation={0}
      sx={{
        width: FOLDED_WIDTH, py: 1, flexShrink: 0, bgcolor: "background.tinted", display: "flex",
        flexDirection: "column", alignItems: "center", gap: 1,
      }}
    >
      <Tooltip title="Show this panel" placement="left" disableInteractive>
        <IconButton size="small" aria-label="Show this panel" onClick={() => onOpen(value)}>
          <KeyboardDoubleArrowLeftIcon />
        </IconButton>
      </Tooltip>
      {tabs.map(tab => (
        <ButtonBase
          key={tab.value}
          aria-label={`Show ${tab.label}`}
          onClick={() => onOpen(tab.value)}
          sx={{
            writingMode: "vertical-rl", typography: "caption", whiteSpace: "nowrap", py: 1, px: 0.5, borderRadius: 1,
            color: value === tab.value ? "primary.main" : "text.secondary",
            fontWeight: value === tab.value ? "fontWeightBold" : "fontWeightRegular",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          {tab.label}
        </ButtonBase>
      ))}
    </Paper>
  );
}
