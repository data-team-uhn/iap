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

import { useAuthenticatedFetch } from "../reLogin";
import {
  type DescendantFilter, type EntityCount, type PropertyFilter, combineFilters, countEntities,
} from "./pagination";

// One set of entities to count, such as those in one state
export interface CountQuery {
  // Tells the query from the others in the same request
  key: string;
  filters: PropertyFilter[];
}

export interface EntityCountsRequest {
  // The homepage to count under; nothing is counted while it is undefined
  homepage?: string;
  queries: CountQuery[];
  // Conditions every query shares, ANDed with each query's own
  filters?: PropertyFilter[];
  childFilter?: DescendantFilter;
  // Counts again whenever it changes
  refreshToken?: number;
}

type Counted = Record<string, EntityCount | undefined>;

// The counts of a request: none yet, or each query's count by its key. A query that could not be
// counted has no count.
export type EntityCounts =
  | { state: "counting" }
  | { state: "counted"; counts: Counted };

// Whether a query has a count to show. Every query has one while counting, so that its tile holds
// its place. After that, only the queries that could be counted have one.
export const hasCountToShow = (counts: EntityCounts, key: string): boolean =>
  counts.state === "counting" || counts.counts[key] !== undefined;

// Each query's new count by its key, or its earlier one when counting it again failed
const mergeCounts = (queries: CountQuery[], results: PromiseSettledResult<EntityCount>[], earlier: Counted): Counted =>
  Object.fromEntries(queries.map((query, index) => {
    const result = results[index];
    return [ query.key, result.status === "fulfilled" ? result.value : earlier[query.key] ];
  }));

// Counts the entities each query matches, on the server, again whenever the request changes. A new
// request shows no counts until its own arrive. Counting the same request again, after a refresh or
// a retry, keeps showing the earlier counts until then, and keeps a query's earlier count if it fails.
export default function useEntityCounts(request: EntityCountsRequest): { counts: EntityCounts; retry: () => void } {
  const { homepage, queries, filters, childFilter, refreshToken } = request;
  const fetchUtil = useAuthenticatedFetch();
  const [ counted, setCounted ] = useState<{ requestKey: string; counts: Counted }>();
  const [ retryCount, setRetryCount ] = useState(0);
  // Only what is counted, so that queries that are new objects with the same content do not count again
  const requestKey = JSON.stringify([ homepage, queries.map(query => [ query.key, query.filters ]), filters,
    childFilter ]);

  useEffect(() => {
    if (homepage === undefined) {
      return undefined;
    }
    let current = true;
    void Promise.allSettled(queries.map(query => countEntities(fetchUtil,
      { homepage, filters: combineFilters(filters ?? [], query.filters), childFilter })))
      .then(results => {
        if (current) {
          setCounted(earlier => ({ requestKey,
            counts: mergeCounts(queries, results, earlier?.requestKey === requestKey ? earlier.counts : {}) }));
        }
      });
    return () => {
      current = false;
    };
  }, [ fetchUtil, requestKey, refreshToken, retryCount ]);

  const retry = useCallback(() => setRetryCount(count => count + 1), []);
  const counts: EntityCounts = counted?.requestKey === requestKey
    ? { state: "counted", counts: counted.counts }
    : { state: "counting" };
  return { counts, retry };
}
