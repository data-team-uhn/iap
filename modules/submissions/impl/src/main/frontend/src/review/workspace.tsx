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

// PRETOTYPE. The frame of a workspace where a submission is worked through, shared by the reviewers' screen and the
// study team's: its contents down the left, part of the frame and tinted like the app bar, the part being read the tab
// of the white page beside it; the page, with a panel down its right, behind folder tabs, sized by dragging the edge
// between them; and either side folded away to a rail that still says what it holds.

import { type ReactNode } from "react";

import KeyboardDoubleArrowLeftOutlined from "@mui/icons-material/KeyboardDoubleArrowLeftOutlined";
import KeyboardDoubleArrowRightOutlined from "@mui/icons-material/KeyboardDoubleArrowRightOutlined";
import { Box, ButtonBase, IconButton, Paper, Stack, Tab, Tabs, Tooltip, Typography, type Theme } from "@mui/material";

import SplitHandle from "@iap/frontend-commons/components/SplitHandle";

import { FOLDED_WIDTH, FoldButton } from "./sidePanel";

// A contents entry: navigation, so it looks it, names in the link colour, a tint under the pointer, and the one
// being read marked by a bar down its side, on the white of the page it is the tab of. Its name is the element of
// class `requirement-name`.
export const contentsEntrySx = (dimmed: boolean) => (theme: Theme) => ({
  borderRadius: 0, alignItems: "flex-start",
  // Each entry set apart from the next by a rule under it
  py: 1, mb: 0, boxShadow: `inset 0 -1px 0 ${(theme.vars ?? theme).palette.divider}`,
  borderInlineStart: "3px solid", borderColor: "transparent",
  "& .requirement-name": { color: "primary.main", fontWeight: "fontWeightMedium" },
  ...dimmed ? { opacity: 0.5 } : {},
  "&:hover": { bgcolor: theme.alpha(theme.palette.background.paper, 0.5) },
  "& .requirement-go": { opacity: 0, transition: theme.transitions.create("opacity") },
  "&:hover .requirement-go, &:focus-visible .requirement-go": { opacity: 1 },
  "&&.Mui-selected, &&.Mui-selected:hover": {
    bgcolor: "background.paper", borderColor: "primary.main",
  },
  "&.Mui-selected .requirement-name": { fontWeight: "fontWeightBold" },
});

// The contents, open: part of the frame, tinted like the app bar, the requirement being read a tab of the white page
// beside it; on a narrow screen, a block of its own above the page. Its title, what chooses what it lists, and the
// list, which scrolls on its own
export function ContentsRail({ title, narrow, controls, tour, onFold, children }: {
  title: string;
  narrow: boolean;
  // Folding it away, from the end of its title's line
  onFold?: () => void;
  controls?: ReactNode;
  // PRETOTYPE: what a guided tour knows it by
  tour?: string;
  children: ReactNode;
}) {
  return (
    <Paper data-tour={tour} sx={{ py: 0.5, width: { xs: "100%", md: 240 }, flexShrink: 0,
      ...narrow ? {} : { display: "flex", flexDirection: "column" },
      overflow: "hidden", bgcolor: { md: "background.tinted" }, boxShadow: { md: "none" },
      mr: { md: -1.5 }, borderTopRightRadius: { md: 0 }, borderBottomRightRadius: { md: 0 },
      borderRight: { md: "none" } }}>
      {/* As tall as when it held a button, its title level with the page's */}
      <Stack direction="row" sx={{ alignItems: "center", minHeight: 34, pl: 1.5, pr: 0.5, pt: 0.75, pb: 0.5,
        boxSizing: "content-box" }}>
        <Typography variant="panelTitle" sx={{ flex: 1 }}>{title}</Typography>
        {!narrow && onFold && <FoldButton side="left" label="Hide the contents" onClick={onFold} />}
      </Stack>
      {controls}
      {children}
    </Paper>
  );
}

// The contents, folded: a button bringing them back, and what they are, read upwards
export function FoldedContents({ label, onOpen, openLabel = "Show the submission contents", inset = false, tour }: {
  label: string;
  onOpen: () => void;
  // What bringing them back says, for those who do not see the strip
  openLabel?: string;
  // PRETOTYPE: inside a panel, as the review's own contents fold, a strip of it rather than a card of its own
  inset?: boolean;
  tour?: string;
}) {
  return (
    // Tinted, as the contents are open
    <Paper data-tour={tour} elevation={0} square={inset} sx={{ width: FOLDED_WIDTH, py: 1, flexShrink: 0, display: "flex",
      flexDirection: "column", alignItems: "center", gap: 1,
      ...inset ? { bgcolor: "transparent", borderInlineEnd: 1, borderColor: "divider" }
        : { bgcolor: "background.tinted" } }}>
      <Tooltip title="Show the contents" placement="right" disableInteractive>
        <IconButton size="small" aria-label={openLabel} onClick={onOpen}>
          <KeyboardDoubleArrowRightOutlined />
        </IconButton>
      </Tooltip>
      <Typography
        variant="caption"
        sx={{ writingMode: "vertical-rl", transform: "rotate(180deg)", color: "text.secondary", whiteSpace: "nowrap" }}
      >
        {label}
      </Typography>
    </Paper>
  );
}

// The side panel, folded: mirroring the contents on the other side, a button bringing it back, and its tabs, read
// downwards, each opening it on that tab
export function FoldedSide<T extends string>({ label, tabs, current, onOpen }: {
  // What the button bringing it back says, such as "Show the notes and the review"
  label: string;
  tabs: readonly (readonly [ T, string ])[];
  current: T;
  onOpen: (tab: T) => void;
}) {
  return (
    // Tinted, as the panel is open
    <Paper elevation={0} sx={{ width: FOLDED_WIDTH, py: 1, flexShrink: 0, bgcolor: "background.tinted", display: "flex",
      flexDirection: "column", alignItems: "center", gap: 1 }}>
      <Tooltip title={label} placement="left" disableInteractive>
        <IconButton size="small" aria-label={label} onClick={() => onOpen(current)}>
          <KeyboardDoubleArrowLeftOutlined />
        </IconButton>
      </Tooltip>
      {tabs.map(([ tab, name ]) => (
        <ButtonBase key={tab} aria-label={`Show the ${name.toLowerCase()}`} onClick={() => onOpen(tab)}
          sx={{ writingMode: "vertical-rl", typography: "caption", whiteSpace: "nowrap", py: 1, px: 0.5,
            borderRadius: 1, color: current === tab ? "primary.main" : "text.secondary",
            fontWeight: current === tab ? "fontWeightBold" : "fontWeightRegular",
            "&:hover": { bgcolor: "action.hover" } }}>
          {name}
        </ButtonBase>
      ))}
    </Paper>
  );
}

// The page beside the contents: white, joined to the contents open beside it. `static` leaves it unpositioned, for
// something laid over the whole workspace to place itself by the workspace
export function WorkspacePage({ narrow, joined, positioned = true, tour, children }: {
  narrow: boolean;
  // Whether the contents are open beside it, its tab
  joined: boolean;
  positioned?: boolean;
  tour?: string;
  children: ReactNode;
}) {
  return (
    <Box sx={{ position: positioned ? "relative" : "static", flex: 1, minWidth: 0, width: "100%", display: "flex" }}>
      <Paper data-tour={tour} sx={{ px: 2, py: 1.5, flex: 1, minWidth: 0, width: "100%",
        ...narrow ? {} : { p: 0, height: "100%", display: "flex", flexDirection: "column",
          overflow: "hidden" },
        ...joined && !narrow ? { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: "none" } : {} }}>
        {children}
      </Paper>
    </Box>
  );
}

// Halfway between the panel's tint and the page's grey, for the tab not shown
export const halfwayTint = (theme: Theme) => {
  const { background } = (theme.vars ?? theme).palette;
  return `color-mix(in srgb, ${background.tinted}, ${background.default})`;
};

// Folder tabs: the one shown on the tint of what it heads, running into it, its name bold under a bar along its top;
// the others halfway between that tint and the page's grey, set back, ruled off from what is under it. On a narrow
// screen, the one shown is on white, as the page is
export function FolderTabs<T extends string>({ value, onChange, tabs, narrow, label }: {
  value: T;
  onChange: (value: T) => void;
  tabs: readonly { value: T; label: ReactNode }[];
  narrow: boolean;
  label: string;
}) {
  return (
    <Tabs
      value={value} onChange={(_event, next: T) => onChange(next)} variant="fullWidth" aria-label={label}
      sx={{ minHeight: 40, flexShrink: 0, bgcolor: halfwayTint,
        "& .MuiTabs-indicator": { top: 0, bottom: "auto", height: 3 },
        "& .MuiTab-root": { minHeight: 40, py: 0.5, textTransform: "none", typography: "subtitle2",
          color: "text.secondary", borderBottom: 1, borderColor: "divider" },
        // Set back: shaded where the panel and the tab shown meet it, as if they lay over it
        "& .MuiTab-root:not(.Mui-selected)": { "--tab-shade": (theme: Theme) => theme.alpha(theme.palette.common.black, 0.16) },
        "& .MuiTab-root:not(.Mui-selected):first-of-type": {
          boxShadow: "inset 0 -5px 5px -5px var(--tab-shade), inset -5px 0 5px -5px var(--tab-shade)" },
        "& .MuiTab-root:not(.Mui-selected):last-of-type": {
          boxShadow: "inset 0 -5px 5px -5px var(--tab-shade), inset 5px 0 5px -5px var(--tab-shade)" },
        "& .MuiTab-root.Mui-selected": { bgcolor: narrow ? "background.paper" : "background.tinted",
          color: "primary.main", fontWeight: "fontWeightBold", borderBottomColor: "transparent" } }}
    >
      {tabs.map(tab => <Tab key={tab.value} value={tab.value} label={tab.label} />)}
    </Tabs>
  );
}

// The panel down the page's right edge: the handle sizing it against the page, then the panel, tinted, its header,
// such as its folder tabs, on its inner edge after the tag folding it away. Folded away, it stays, hidden, so what
// the page lists into it stays in step. `over` lays it over the whole workspace, from beside the folded contents
export function SidePanel({ width, shown, onWidth, container, least, pageLeast, onReset, resizeLabel, header,
  onFold, foldLabel, over = false, plain = false, tour, children }: {
  width: number;
  shown: boolean;
  onWidth: (width: number) => void;
  container: () => HTMLElement | null;
  least: number;
  pageLeast: number;
  onReset: () => void;
  resizeLabel: string;
  header?: ReactNode;
  onFold?: () => void;
  foldLabel?: string;
  over?: boolean;
  // On the page's white rather than the panels' tint, as a letter is shown
  plain?: boolean;
  tour?: string;
  children: ReactNode;
}) {
  return (
    <>
      {shown && (
        <SplitHandle width={width} onWidth={onWidth} container={container} min={least} reserve={pageLeast}
          label={resizeLabel} onReset={onReset} />
      )}
      <Box data-tour={tour} sx={{ width, flexShrink: 0, height: "100%", display: shown ? "flex" : "none",
        flexDirection: "column", bgcolor: plain ? "background.paper" : "background.tinted", position: "relative",
        ...over ? { position: "absolute",
          top: 0, right: 0, bottom: 0, left: (theme: Theme) => `calc(${FOLDED_WIDTH}px + ${theme.spacing(1.5)})`,
          width: "auto", zIndex: 2, borderRadius: 1, border: 1, borderColor: "divider",
          overflow: "hidden" } : {} }}>
        {/* PRETOTYPE: its header, after the button folding it away on its inner edge */}
        {(header ?? (onFold && foldLabel)) && (
          <Stack direction="row" sx={{ pl: 0.5, bgcolor: halfwayTint, flexShrink: 0, position: "relative",
            alignItems: "center" }}>
            {onFold && foldLabel && <FoldButton side="right" label={foldLabel} onClick={onFold} />}
            <Box sx={{ flex: 1, minWidth: 0 }}>{header}</Box>
          </Stack>
        )}
        {children}
      </Box>
    </>
  );
}
