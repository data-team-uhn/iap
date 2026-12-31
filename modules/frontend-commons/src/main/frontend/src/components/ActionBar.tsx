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

import { Fragment, useEffect, useState } from "react";

import { getActions, type ActionComponent } from "../actionsManager";
import { PageActions } from "./PageActions";

// Shows the actions contributed to an extension point, in order, and passes each one the remaining props.
// `point` is the node name of the extension point. `place` names where the page shows the actions; without
// it, only the actions that name no places are shown. Each action decides for itself whether it renders.
// They sit in a row, or are the lines of the menu they are in. If the extension point cannot be read, the bar shows
// nothing.
function ActionBar({ point, place, ...props }: { point: string; place?: string } & Record<string, unknown>) {
  const [ actions, setActions ] = useState<ActionComponent[]>([]);

  useEffect(() => {
    let cancelled = false;
    getActions(point, place)
      .then(loaded => {
        if (!cancelled) {
          setActions(loaded);
        }
      })
      .catch((err: unknown) => console.error(`Something went wrong loading the ${point} actions`, err));
    return () => {
      cancelled = true;
    };
  }, [ point, place ]);

  if (actions.length === 0) {
    return null;
  }
  return (
    <PageActions>
      { actions.map((Action, index) => <Fragment key={`action-${index}`}><Action {...props} /></Fragment>) }
    </PageActions>
  );
}

export default ActionBar;
