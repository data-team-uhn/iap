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

import { useState, type ReactNode } from "react";

import CancelIcon from "@mui/icons-material/Cancel";
import {
  Box,
  CircularProgress,
  Step,
  StepIcon,
  type StepIconProps,
  StepLabel,
  Stepper,
  Typography,
  type TypographyProps,
  useMediaQuery,
} from "@mui/material";
import { type Breakpoint, type Theme, useTheme } from "@mui/material/styles";
import { visuallyHidden } from "@mui/utils";

// How the steps are laid out. `compact` keeps to one line, with only the step underway and how far
// along it is.
export type StepProgressLayout = "horizontal" | "vertical" | "compact";

interface StepProgressProps {
  // The steps' labels, in order.
  steps: readonly string[];
  // Index of the step underway. A value equal to `steps.length` means every step is done.
  activeStep: number;
  // Why the step underway stopped. It is drawn as failed, and the steps before it stay completed.
  // Ignored once every step is done.
  error?: string;
  // Whether the step at `activeStep` has not started, such as when it waits for the user. It is then
  // highlighted without the ring that says work is going on.
  waiting?: boolean;
  // One layout, or one per breakpoint, which applies from that breakpoint up. Below the smallest
  // breakpoint given, the layout is `compact`. By default `compact`, and `horizontal` from `sm`.
  layout?: StepProgressLayout | Partial<Record<Breakpoint, StepProgressLayout>>;
  // The palette colour the step underway, and the pulse that leads to it, are drawn in: by default
  // the secondary accent; `assistant` for work an AI assistant does, as its contributions are
  // coloured everywhere else.
  accent?: StepAccent;
}

export type StepAccent = "primary" | "secondary" | "assistant";

interface StepsProps {
  steps: readonly string[];
  activeStep: number;
  error?: string;
  waiting: boolean;
  // The step that just ended, while the next one arrives.
  ended?: number;
}

const DEFAULT_LAYOUT = { xs: "compact", sm: "horizontal" } as const;

const ICON_SIZE = 36;

// How long the move from one step to the next takes, before the next one shows as underway.
const ARRIVAL = "0.7s";

// Set on the root from `accent`.
const ACCENT = "var(--iap-step-accent)";

const classes = {
  ring: "StepProgress-ring",
  ended: "StepProgress-ended",
  arriving: "StepProgress-arriving",
  leaving: "StepProgress-leaving",
  entering: "StepProgress-entering",
} as const;

function useLayout(layout: NonNullable<StepProgressProps["layout"]>): StepProgressLayout {
  const theme = useTheme();
  const options = { noSsr: true };
  const matches: Record<Breakpoint, boolean> = {
    xs: true,
    sm: useMediaQuery(theme.breakpoints.up("sm"), options),
    md: useMediaQuery(theme.breakpoints.up("md"), options),
    lg: useMediaQuery(theme.breakpoints.up("lg"), options),
    xl: useMediaQuery(theme.breakpoints.up("xl"), options),
  };
  if (typeof layout === "string") {
    return layout;
  }
  let chosen: StepProgressLayout = DEFAULT_LAYOUT.xs;
  for (const breakpoint of theme.breakpoints.keys) {
    const value = layout[breakpoint];
    if (value !== undefined && matches[breakpoint]) {
      chosen = value;
    }
  }
  return chosen;
}

// Remembers the step left behind when the bar last moved forward.
function useEndedStep(step: number): number | undefined {
  const [seen, setSeen] = useState<{ step: number; ended?: number }>({ step });
  if (seen.step === step) {
    return seen.ended;
  }
  const ended = step > seen.step ? seen.step : undefined;
  setSeen({ step, ended });
  return ended;
}

// The space for a step's icon. Its size is fixed, so the label does not shift as the ring comes and
// goes.
function IconSlot({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        position: "relative",
        display: "grid",
        placeItems: "center",
        width: ICON_SIZE,
        height: ICON_SIZE,
        flexShrink: 0,
      }}
    >
      {children}
    </Box>
  );
}

function Ring() {
  return (
    <Box className={classes.ring} aria-hidden sx={{ position: "absolute", inset: 0, display: "flex", color: ACCENT }}>
      <CircularProgress color="inherit" size={ICON_SIZE} sx={{ opacity: 0.5 }} />
    </Box>
  );
}

function DoneIcon() {
  return <StepIcon icon="" completed />;
}

function FailedIcon() {
  return <CancelIcon color="error" />;
}

function WaitingStepIcon(props: StepIconProps) {
  return <IconSlot><StepIcon {...props} /></IconSlot>;
}

function StepProgressIcon({ active, completed, error, ...rest }: StepIconProps) {
  if (error) {
    return <IconSlot><FailedIcon /></IconSlot>;
  }
  return (
    <IconSlot>
      {active ? <Ring /> : null}
      <StepIcon active={active} completed={completed} {...rest} />
    </IconSlot>
  );
}

interface FailureProps {
  label: string | undefined;
  message: string;
  labelHidden?: boolean;
  variant?: TypographyProps["variant"];
}

function Failure({ label = "", message, labelHidden = false, variant = "body2" }: FailureProps) {
  return (
    <Typography role="alert" variant={variant} color="error" sx={{ minWidth: 0 }}>
      <Box component="span" sx={labelHidden ? visuallyHidden : undefined}>{`${label} stopped. `}</Box>
      {message}
    </Typography>
  );
}

function LinearSteps({ steps, activeStep, error, waiting, ended, orientation }: StepsProps & {
  orientation: "horizontal" | "vertical";
}) {
  const getStepClass = (index: number) => {
    if (ended === undefined) {
      return undefined;
    }
    if (index === activeStep) {
      return classes.arriving;
    }
    return index === ended ? classes.ended : undefined;
  };
  return (
    <>
      <Stepper activeStep={activeStep} orientation={orientation}>
        {steps.map((label, index) => {
          const failure = index === activeStep ? error : undefined;
          return (
            // Positions identify steps; labels need not be unique.
            <Step key={index} className={getStepClass(index)}>
              <StepLabel
                error={failure !== undefined}
                optional={failure !== undefined && orientation === "vertical"
                  ? <Failure label={label} message={failure} labelHidden variant="caption" />
                  : undefined}
                slots={{ stepIcon: waiting && index === activeStep ? WaitingStepIcon : StepProgressIcon }}
              >
                {label}
              </StepLabel>
            </Step>
          );
        })}
      </Stepper>
      {orientation === "horizontal" && error !== undefined
        ? <Box sx={{ mt: 1 }}><Failure label={steps[activeStep]} message={error} /></Box>
        : null}
    </>
  );
}

interface CompactLineProps {
  icon: ReactNode;
  children: ReactNode;
  className?: string;
  "aria-hidden"?: true;
}

function CompactLine({ icon, children, ...rest }: CompactLineProps) {
  return (
    <Box {...rest} sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <IconSlot>{icon}</IconSlot>
      {children}
    </Box>
  );
}

function CompactLabel({ children }: { children: ReactNode }) {
  return <Typography variant="body2" noWrap sx={{ minWidth: 0 }}>{children}</Typography>;
}

function CompactSteps({ steps, activeStep, error, waiting, ended }: StepsProps) {
  const done = activeStep >= steps.length;
  let line: ReactNode;
  if (error !== undefined) {
    line = (
      <CompactLine icon={<FailedIcon />}>
        <Failure label={steps[activeStep]} message={error} />
      </CompactLine>
    );
  } else if (done) {
    line = (
      <CompactLine
        className={ended === undefined ? undefined : classes.ended}
        icon={<DoneIcon />}
      >
        <CompactLabel>{steps.at(-1)}</CompactLabel>
      </CompactLine>
    );
  } else {
    const counter = (
      <Typography aria-hidden variant="caption" sx={{ fontSize: "0.625rem", fontWeight: "fontWeightMedium", lineHeight: 1 }}>
        {`${activeStep + 1}/${steps.length}`}
      </Typography>
    );
    const icon = <>{waiting ? null : <Ring />}{counter}</>;
    line = <CompactLine icon={icon}><CompactLabel>{steps[activeStep]}</CompactLabel></CompactLine>;
  }
  if (ended === undefined || done) {
    return line;
  }
  return (
    <Box key={activeStep} sx={{ display: "grid", "& > *": { gridArea: "1 / 1" } }}>
      <CompactLine className={classes.leaving} aria-hidden icon={<DoneIcon />}>
        <CompactLabel>{steps[ended]}</CompactLabel>
      </CompactLine>
      <Box className={classes.entering} sx={{ display: "flex", minWidth: 0 }}>{line}</Box>
    </Box>
  );
}

// A band of the accent colour swept once along a connector, in its direction.
const sweep = (axis: "X" | "Y", easing: string) => ({
  backgroundImage: `linear-gradient(${axis === "X" ? "90deg" : "180deg"}, transparent, ${ACCENT}, transparent)`,
  backgroundSize: axis === "X" ? "40% 100%" : "100% 40%",
  animation: `stepProgressSweep${axis} ${ARRIVAL} ${easing}`,
});

const sweepFrames = (axis: "X" | "Y") => ({
  from: { opacity: 1, [`backgroundPosition${axis}`]: "-70%" },
  to: { opacity: 1, [`backgroundPosition${axis}`]: "170%" },
});

const rootSx = (accent: StepAccent) => (theme: Theme) => {
  const { palette } = theme.vars ?? theme;
  const fade = `${theme.transitions.duration.shorter}ms`;
  const pop = `${theme.transitions.duration.complex}ms`;
  const { easeIn, easeOut } = theme.transitions.easing;
  return {
    width: "100%",
    "--iap-step-accent": palette[accent].main,
    "@keyframes stepProgressSweepX": sweepFrames("X"),
    "@keyframes stepProgressSweepY": sweepFrames("Y"),
    "@keyframes stepProgressPop": { "50%": { scale: "1.25" } },
    "@keyframes stepProgressFadeIn": { from: { opacity: 0 } },
    "@keyframes stepProgressFadeOut": { to: { opacity: 0, visibility: "hidden" } },
    "@keyframes stepProgressSettleIcon": { from: { color: palette.text.disabled } },
    "@keyframes stepProgressSettleLabel": { from: { color: palette.text.secondary } },
    "& .MuiStepIcon-root.Mui-active": { color: ACCENT },
    "& .MuiStepIcon-root.Mui-completed": { color: palette.primary.main },
    "& .MuiStepConnector-vertical": { marginLeft: `${ICON_SIZE / 2 - 0.5}px` },
    [`& .${classes.leaving}`]: { display: "none" },
    "@media (prefers-reduced-motion: reduce)": {
      "& .MuiCircularProgress-root, & .MuiCircularProgress-circle": { animation: "none" },
    },
    "@media (prefers-reduced-motion: no-preference)": {
      [`& .${classes.ended} .MuiStepIcon-root, & .${classes.leaving} .MuiStepIcon-root`]: {
        animation: `stepProgressPop ${pop} ${easeOut}`,
      },
      [`& .${classes.arriving}`]: {
        "& .MuiStepConnector-root": { position: "relative" },
        "& .MuiStepConnector-root::after": {
          content: "\"\"",
          position: "absolute",
          opacity: 0,
          backgroundRepeat: "no-repeat",
        },
        "& .MuiStepConnector-horizontal::after": {
          insetInline: 0,
          top: "50%",
          height: 3,
          translate: "0 -50%",
          ...sweep("X", easeOut),
        },
        "& .MuiStepConnector-vertical::after": { insetBlock: 0, left: -1, width: 3, ...sweep("Y", easeOut) },
        "& .MuiStepIcon-root": { animation: `stepProgressSettleIcon ${fade} ${easeIn} ${ARRIVAL} backwards` },
        "& .MuiStepLabel-label": { animation: `stepProgressSettleLabel ${fade} ${easeIn} ${ARRIVAL} backwards` },
        [`& .${classes.ring}`]: { animation: `stepProgressFadeIn ${fade} ${easeIn} ${ARRIVAL} backwards` },
      },
      [`& .${classes.leaving}`]: {
        display: "flex",
        animation: `stepProgressFadeOut ${fade} ${easeOut} ${ARRIVAL} forwards`,
      },
      [`& .${classes.entering}`]: { animation: `stepProgressFadeIn ${fade} ${easeIn} ${ARRIVAL} backwards` },
    },
  };
};

// Work moving through named steps. The step underway has a faded ring around it. When a step ends, it
// takes its check mark, a pulse runs along to the next one, and that one starts once the pulse lands.
function StepProgress({
  steps, activeStep, error, waiting = false, layout = DEFAULT_LAYOUT, accent = "secondary",
}: StepProgressProps) {
  const resolved = useLayout(layout);
  const ended = useEndedStep(activeStep);
  const done = activeStep >= steps.length;
  const failure = done ? undefined : error;
  const isWaiting = waiting && failure === undefined;
  const props = {
    steps, activeStep, error: failure, waiting: isWaiting, ended: failure === undefined ? ended : undefined,
  };
  const status = done
    ? `All ${steps.length} steps done.`
    : `Step ${activeStep + 1} of ${steps.length}. ${steps[activeStep] ?? ""}${isWaiting ? ", not started" : ""}.`;
  return (
    <Box sx={rootSx(accent)}>
      <Box role="status" sx={visuallyHidden}>{status}</Box>
      {resolved === "compact" ? <CompactSteps {...props} /> : <LinearSteps {...props} orientation={resolved} />}
    </Box>
  );
}

export default StepProgress;
