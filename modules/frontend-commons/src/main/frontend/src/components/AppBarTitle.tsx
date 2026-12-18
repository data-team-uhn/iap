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

import { Children, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import ExpandMore from "@mui/icons-material/ExpandMore";
import {
  Box,
  ButtonBase,
  ClickAwayListener,
  Link,
  Paper,
  Popper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { visuallyHidden } from "@mui/utils";

import { TOUCH_TARGET } from "../touchTarget";
import { usePhone } from "../usePhone";

const ELLIPSIS = { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

// One line of the first row; what does not fit wraps below it, where the row clips it
const LINE = 24;

export interface Detail {
  // What the value is, such as "Time left"
  label: string;
  value: ReactNode;
}

interface AppBarTitleProps {
  // The page's title, such as the submission's title
  title: string;
  // What names the subject, such as "IA-00012". It is never shortened, and on a phone it replaces the title.
  identifier?: string;
  // The subject's version, as a label or a menu of versions
  version?: ReactNode;
  // Chips for the subject's state. Each child is one item, hidden on its own.
  status?: ReactNode;
  // Facts about the subject, the most important first, since the last are hidden first
  details?: Detail[];
  // A sentence on the subject. It is shown only under "More details".
  description?: ReactNode;
}

// A page's heading laid out for the app bar, through AppBarHeading: a line of identifier, version, chips and
// details over the title. What does not fit on the line, and what is too long for the title, is under a "More
// details" drop-down instead. A phone shows only the identifier, or the title where there is none.
function AppBarTitle({
  title,
  identifier,
  version,
  status,
  details = [],
  description,
}: AppBarTitleProps) {
  const phone = usePhone();
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // The element showing the title, which changes as the screen passes phone width
  const [ titleElement, setTitleElement ] = useState<HTMLElement | null>(null);
  const [ open, setOpen ] = useState(false);
  const [ clipped, setClipped ] = useState<ReadonlySet<string>>(new Set());
  const [ cutShort, setCutShort ] = useState(false);
  const panelId = useId();

  const statuses = Children.toArray(status);
  const items = [
    ...(version ? [ { key: "version", node: version, label: undefined } ] : []),
    ...statuses.map((node, index) => ({ key: `status-${index}`, node, label: undefined })),
    ...details.map(({ label, value }, index) => ({ key: `detail-${index}`, node: value, label })),
  ];
  const itemKeys = items.map(item => item.key).join();

  useEffect(() => {
    const row = rowRef.current;
    if (!row || typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const observer = new IntersectionObserver(entries => {
      setClipped(before => {
        const after = new Set(before);
        for (const { target, intersectionRatio } of entries) {
          const key = String(target.getAttribute("data-item"));
          if (intersectionRatio < 1) {
            after.add(key);
          } else {
            after.delete(key);
          }
        }
        return after;
      });
    }, { root: row, threshold: 1 });
    row.querySelectorAll("[data-item]").forEach(item => observer.observe(item));
    return () => { observer.disconnect(); };
  }, [ itemKeys, phone ]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [ open ]);

  useLayoutEffect(() => {
    if (!titleElement) {
      return undefined;
    }
    const measure = () => setCutShort(titleElement.scrollWidth > titleElement.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(titleElement);
    return () => { observer.disconnect(); };
  }, [ titleElement, title ]);

  const hidden = phone ? items : items.filter(item => clipped.has(item.key));
  const titleHidden = cutShort || (phone && !!identifier);
  const hiddenChips = hidden.filter(item => !item.label);
  const hiddenDetails = hidden.filter(item => item.label);
  const anyHidden = hidden.length > 0 || titleHidden || !!description;
  const trigger = phone ? (identifier ?? title) : undefined;

  return (
    <Box ref={rootRef} sx={{ minInlineSize: 0 }}>
      { phone && !anyHidden && (
        <Typography
          ref={setTitleElement}
          variant="subtitle1"
          component="h1"
          sx={{ ...ELLIPSIS, px: 1, fontWeight: "fontWeightBold", color: "primary.main" }}
        >
          {title}
        </Typography>
      )}
      { phone && anyHidden && (
        <>
          <ButtonBase
            aria-label={`${trigger}, more details`}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen(!open)}
            sx={{ ...TOUCH_TARGET, px: 1, gap: 0.5, borderRadius: 1, color: "primary.main", maxInlineSize: "100%" }}
          >
            <Typography ref={setTitleElement} variant="subtitle1" sx={{ ...ELLIPSIS, fontWeight: "fontWeightBold" }}>
              {trigger}
            </Typography>
            <ExpandMore sx={{ transform: open ? "rotate(180deg)" : undefined }} />
          </ButtonBase>
          <Typography component="h1" sx={visuallyHidden}>{title}</Typography>
        </>
      )}
      { !phone && (
        <>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, minInlineSize: 0 }}>
            { identifier && (
              <Typography variant="caption" sx={{ color: "primary.main", fontWeight: "fontWeightBold", flexShrink: 0 }}>
                {identifier}
              </Typography>
            )}
            <Box
              ref={rowRef}
              sx={{
                display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, flex: 1, minInlineSize: 0,
                blockSize: LINE, overflow: "hidden",
                // A chip tints its color over the paper. The bar is a tinted surface instead, so the chips tint over that
                "--mui-palette-background-paper": "var(--mui-palette-background-tinted)",
              }}
            >
              { items.map(({ key, node }) => (
                <Box
                  key={key}
                  data-item={key}
                  // A clipped item is reached through its copy under More details
                  inert={clipped.has(key)}
                  // An item with nothing to show, such as a chip for a tag the subject lacks, takes back its column gap
                  sx={{ display: "flex", alignItems: "center", gap: 0.5, flexShrink: 0, typography: "caption",
                    "&:empty": { ml: -1 } }}
                >
                  {node}
                </Box>
              ))}
            </Box>
            { anyHidden && (
              <Link
                component="button"
                variant="caption"
                underline="hover"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={() => setOpen(!open)}
                sx={{ ...TOUCH_TARGET, flexShrink: 0, whiteSpace: "nowrap" }}
              >
                More details…
              </Link>
            )}
          </Stack>
          <Tooltip title={cutShort ? title : ""}>
            <Typography
              ref={setTitleElement}
              variant="subtitle1"
              component="h1"
              sx={{ ...ELLIPSIS, fontWeight: "fontWeightBold", color: "primary.main", lineHeight: 1.3 }}
            >
              {title}
            </Typography>
          </Tooltip>
        </>
      )}
      <Popper
        open={open && anyHidden}
        anchorEl={() => rootRef.current?.closest("header") ?? rootRef.current as HTMLElement}
        placement="bottom-start"
        id={panelId}
        role="region"
        aria-label="More details"
        sx={{ zIndex: "modal" }}
      >
        <ClickAwayListener onClickAway={() => setOpen(false)}>
          <Paper
            elevation={4}
            sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1, maxInlineSize: "min(100vw, 480px)" }}
          >
            { titleHidden && <Typography variant="subtitle1" sx={{ fontWeight: "fontWeightBold" }}>{title}</Typography> }
            { hiddenChips.length > 0 && (
              <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                { hiddenChips.map(item => <Box key={item.key}>{item.node}</Box>) }
              </Stack>
            )}
            { hiddenDetails.map(item => (
              <Typography key={item.key} variant="body2" component="div">
                <b>{item.label}</b>{" "}{item.node}
              </Typography>
            ))}
            { description && <Typography variant="description">{description}</Typography> }
          </Paper>
        </ClickAwayListener>
      </Popper>
    </Box>
  );
}

export default AppBarTitle;
