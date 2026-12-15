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

import { useEffect, useState } from "react";

import { CircularProgress } from "@mui/material";

const SPINNER_DELAY_MS = 300;

interface DelayedSpinnerProps {
  // What is loading, read out as the spinner's name, such as "Loading the dashboard".
  label: string;
  // The spinner's diameter in pixels; MUI's default when left out.
  size?: number;
}

// A spinner in place of content that is still loading. It appears only once the load has taken a moment,
// so a quick load does not flash one. It waits with a timer: a delayed Fade drops its delay under reduced
// motion.
function DelayedSpinner({ label, size }: DelayedSpinnerProps) {
  const [ shown, setShown ] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SPINNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return shown
    ? <CircularProgress aria-label={label} size={size} sx={{ display: "block", mx: "auto", my: 2 }} />
    : null;
}

export default DelayedSpinner;
