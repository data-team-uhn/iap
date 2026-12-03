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

import { Children, useId, useRef, useState, type ReactNode, type RefCallback } from "react";

import ExpandMore from "@mui/icons-material/ExpandMore";
import { Box, ButtonBase, Link, Popover, Stack, Tooltip, Typography } from "@mui/material";
import { visuallyHidden } from "@mui/utils";

import { TOUCH_TARGET } from "../touchTarget";
import { useClippedItems } from "../useClippedItems";
import { useCutShort } from "../useCutShort";
import { usePhone } from "../usePhone";

// The height of the heading's first line, and of each item on it, so that what wraps below it is clipped whole. It
// holds a small chip, and grows with the reader's font size.
const LINE_HEIGHT = "max(24px, 1.5rem)";

export interface Detail {
  // What the value is, such as "Time left"
  label: string;
  value: ReactNode;
}

interface AppBarTitleProps {
  // The page's title, such as the submission's title
  title: string;
  // What names the subject, such as "IA-00012". On a wide screen it is never shortened. On a phone it replaces the
  // title, and is under "More details" too when it is cut short.
  identifier?: string;
  // The subject's version, as a label or a menu of versions
  version?: ReactNode;
  // Chips for the subject's state. Each child is one item, hidden on its own. Pass several as an array, since a
  // fragment is one child.
  status?: ReactNode;
  // Facts about the subject, the most important first, since the last are hidden first
  details?: Detail[];
  // A sentence on the subject. It is shown only under "More details".
  description?: ReactNode;
}

// One thing on the heading's first line. Only a detail has a label, which is shown under "More details".
interface Item {
  key: string;
  node: ReactNode;
  label?: string;
}

const itemsOf = ({ version, status, details = [] }: AppBarTitleProps): Item[] => [
  ...(version ? [ { key: "version", node: version } ] : []),
  ...Children.toArray(status).map((node, index) => ({ key: `status-${index}`, node })),
  ...details.map(({ label, value }, index) => ({ key: `detail-${index}`, node: value, label })),
];

// What makes a button open "More details"
interface TriggerProps {
  "aria-haspopup": "dialog";
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
  onClick: () => void;
}

interface HeadingProps {
  title: string;
  identifier?: string;
  // Takes the element that shows the title, or on a phone what replaces it
  titleRef: RefCallback<HTMLElement>;
  // Undefined while there is nothing under "More details"
  trigger?: TriggerProps;
}

// A page's heading laid out for the app bar, through AppBarHeading: a line of identifier, version, chips and
// details over the title. What does not fit on the line, and what is too long for the title, is under a "More
// details" drop-down instead. A phone shows only the identifier, or the title where there is none.
function AppBarTitle(props: AppBarTitleProps) {
  const { title, identifier, description } = props;
  const phone = usePhone();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [ line, setLine ] = useState<HTMLElement | null>(null);
  const [ titleElement, setTitleElement ] = useState<HTMLElement | null>(null);
  const [ open, setOpen ] = useState(false);

  const items = itemsOf(props);
  const clipped = useClippedItems(line, items.map(item => item.key).join());
  const replacement = phone ? identifier : undefined;
  const cutShort = useCutShort(titleElement, replacement ?? title);

  const hidden = phone ? items : items.filter(item => clipped.has(item.key));
  const titleHidden = cutShort || replacement !== undefined;
  const anyHidden = hidden.length > 0 || titleHidden || !!description;
  const heading: HeadingProps = {
    title,
    identifier,
    titleRef: setTitleElement,
    trigger: anyHidden
      ? {
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-controls": open ? panelId : undefined,
        onClick: () => setOpen(true),
      }
      : undefined,
  };

  return (
    <Box ref={root} sx={{ minInlineSize: 0 }}>
      { phone
        ? <PhoneHeading {...heading} />
        : <WideHeading {...heading} items={items} clipped={clipped} lineRef={setLine} cutShort={cutShort} /> }
      <Popover
        open={open && anyHidden}
        onClose={() => setOpen(false)}
        anchorEl={() => root.current?.closest("header") ?? root.current}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{
          paper: {
            id: panelId,
            role: "dialog",
            "aria-label": "More details",
            sx: { p: 2, display: "flex", flexDirection: "column", gap: 1, maxInlineSize: 480 },
          },
        }}
      >
        { replacement && cutShort && <Typography variant="body2">{replacement}</Typography> }
        { titleHidden && <Typography variant="subtitle1" sx={{ fontWeight: "fontWeightBold" }}>{title}</Typography> }
        <HiddenItems items={hidden} />
        { description && <Typography variant="description">{description}</Typography> }
      </Popover>
    </Box>
  );
}

// The identifier alone, or the title where there is none. It opens "More details" where there are any.
function PhoneHeading({ title, identifier, titleRef, trigger }: HeadingProps) {
  const shown = identifier ?? title;
  if (!trigger) {
    return (
      <Typography
        ref={titleRef}
        variant="subtitle1"
        component="h1"
        noWrap
        sx={{ px: 1, fontWeight: "fontWeightBold", color: "primary.main" }}
      >
        {shown}
      </Typography>
    );
  }
  const button = (
    <ButtonBase
      aria-label={`${shown}, more details`}
      {...trigger}
      sx={{ ...TOUCH_TARGET, px: 1, gap: 0.5, borderRadius: 1, color: "primary.main", maxInlineSize: "100%" }}
    >
      <Typography
        ref={titleRef}
        variant="subtitle1"
        component="span"
        noWrap
        sx={{ minInlineSize: 0, fontWeight: "fontWeightBold" }}
      >
        {shown}
      </Typography>
      <ExpandMore sx={{ transform: trigger["aria-expanded"] ? "rotate(180deg)" : undefined }} />
    </ButtonBase>
  );
  // The page has one heading, its title: the button where it shows the title, or else a hidden one
  return identifier
    ? <>{button}<Typography component="h1" sx={visuallyHidden}>{title}</Typography></>
    : <Typography component="h1" sx={{ display: "flex", minInlineSize: 0 }}>{button}</Typography>;
}

interface WideHeadingProps extends HeadingProps {
  items: Item[];
  // The keys of the items that do not fit on the line
  clipped: ReadonlySet<string>;
  lineRef: RefCallback<HTMLElement>;
  // Whether the title is too long for its line
  cutShort: boolean;
}

function WideHeading({
  title, identifier, titleRef, trigger, items, clipped, lineRef, cutShort,
}: WideHeadingProps) {
  return (
    <>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1, minInlineSize: 0 }}>
        { identifier && (
          <Typography variant="caption" sx={{ color: "primary.main", fontWeight: "fontWeightBold", flexShrink: 0 }}>
            {identifier}
          </Typography>
        )}
        <Box
          ref={lineRef}
          sx={{
            display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, flex: 1, minInlineSize: 0,
            blockSize: LINE_HEIGHT, overflow: "hidden",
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
              sx={{
                display: "flex", alignItems: "center", gap: 0.5, flexShrink: 0, minBlockSize: LINE_HEIGHT,
                typography: "caption",
                // An item with nothing to show, such as a chip for a tag the subject lacks, takes back its column gap.
                // The first one takes the gap after it. Before it is outside the line, where it counts as clipped.
                "&:empty": { ml: -1 },
                "&:empty:first-of-type": { ml: 0, mr: -1 },
              }}
            >
              {node}
            </Box>
          ))}
        </Box>
        { trigger && (
          <Link
            component="button"
            variant="caption"
            underline="hover"
            {...trigger}
            sx={{ ...TOUCH_TARGET, flexShrink: 0, whiteSpace: "nowrap" }}
          >
            More details…
          </Link>
        )}
      </Stack>
      <Tooltip title={cutShort ? title : ""}>
        <Typography
          ref={titleRef}
          variant="subtitle1"
          component="h1"
          noWrap
          sx={{ fontWeight: "fontWeightBold", color: "primary.main", lineHeight: 1.3 }}
        >
          {title}
        </Typography>
      </Tooltip>
    </>
  );
}

// The items that are not on the line: the version and the chips in a row, then each detail after its label
function HiddenItems({ items }: { items: Item[] }) {
  const chips = items.filter(item => item.label === undefined);
  const details = items.filter(item => item.label !== undefined);
  return (
    <>
      { chips.length > 0 && (
        <Stack direction="row" sx={{ flexWrap: "wrap", alignItems: "center", gap: 1 }}>
          { chips.map(item => <Box key={item.key}>{item.node}</Box>) }
        </Stack>
      )}
      { details.map(item => (
        <Typography key={item.key} variant="body2" component="div">
          <b>{item.label}</b>{" "}{item.node}
        </Typography>
      ))}
    </>
  );
}

export default AppBarTitle;
