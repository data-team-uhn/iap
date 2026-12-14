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

import { useCallback, useEffect, useState } from "react";

import { currentValue, readProfile, saveProfile } from "@iap/user-profiles/profileApi";

// One of the signed-in person's preferences, as a value and a way to change it. The value is undefined until the
// profile has been read, so that nothing is shown on a guess, and empty when nothing is recorded or the profile
// cannot be read. A change shows at once and is then saved: the returned promise says whether the save took, and a
// save that did not take leaves the change in place for this page alone, so the person is not asked twice.
export function useProfilePreference(name: string): [ string | undefined, (value: string) => Promise<boolean> ] {
  const [ value, setValue ] = useState<string>();

  useEffect(() => {
    let current = true;
    void readProfile(fetch)
      .then(profile => profile.fields.find(field => field.name === name))
      .then(field => (field ? currentValue(field) : ""), () => "")
      .then(found => {
        // A value set while the profile was being read is newer than what it holds
        if (current) {
          setValue(shown => shown ?? found);
        }
      });
    return () => {
      current = false;
    };
  }, [ name ]);

  const change = useCallback((next: string) => {
    setValue(next);
    return saveProfile(fetch, { [name]: next })
      .then(outcome => outcome.status === "success", () => false);
  }, [ name ]);

  return [ value, change ];
}
