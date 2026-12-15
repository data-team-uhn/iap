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

import { createElement } from "react";

import { Typography } from "@mui/material";

import ErrorBoundary from "@iap/frontend-commons/components/ErrorBoundary";

import { getRequirementComponent, type RequirementComponentProps } from "./requirementComponents";
import { registerBuiltinRequirementComponents } from "./requirements";

registerBuiltinRequirementComponents();

const CANNOT_COMPLETE_HERE = (
  <Typography variant="placeholder">This part of the request cannot be completed here yet.</Typography>
);

function ChosenBody(props: RequirementComponentProps) {
  const Body = getRequirementComponent(props.requirement);
  if (!Body) {
    return CANNOT_COMPLETE_HERE;
  }
  // react-hooks/static-components refuses <Body/> for a component chosen during render
  return createElement(Body, props);
}

// What a requirement asks for, drawn by the component registered for its kind. A kind with no
// component, or whose component fails, says it cannot be completed here yet.
function RequirementBody(props: RequirementComponentProps) {
  return <ErrorBoundary fallback={CANNOT_COMPLETE_HERE}><ChosenBody {...props} /></ErrorBoundary>;
}

export default RequirementBody;
