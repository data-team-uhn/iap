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

// How long the page size has to stay the same before it is asked for
export const SETTLE_MILLISECONDS = 150;

// The page size to read from the server. One the grid works out from its own height changes several times while the
// page around it loads, and each change would read the list again, so it is taken once it stops changing. It is
// undefined until then, and after that the last one taken. The first page keeps the largest one taken, since it
// already holds the rows a smaller one needs; the caller shows as many as fit. Any other page size is taken as it is.
export default function useSettledPageSize(pageSize: number, automatic: boolean, firstPage: boolean):
  number | undefined {
  const [ taken, setTaken ] = useState<{ last: number; largest: number }>();
  useEffect(() => {
    if (!automatic) {
      return undefined;
    }
    const timer = setTimeout(() => setTaken(before =>
      ({ last: pageSize, largest: Math.max(pageSize, before?.largest ?? 0) })), SETTLE_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [ pageSize, automatic ]);
  if (!automatic) {
    return pageSize;
  }
  return firstPage ? taken?.largest : taken?.last;
}
