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

import { Stack } from "@mui/material";

import { useStoredSetting } from "../useStoredSetting";
import CountTiles, { type TileDefinition } from "./CountTiles";
import EntityDataGrid, { type EntityDataGridProps } from "./EntityDataGrid";
import { combineFilters } from "./pagination";
import { getEntityTypeConfig } from "./registry";
import useEntityCounts, { hasCountToShow } from "./useEntityCounts";

// `rows` is left out, since the tiles count what is on the server
export interface CountTilesDataGridProps extends Omit<EntityDataGridProps, "rows"> {
  // Each tile's filters are ANDed with the grid's own `filters`
  tiles: TileDefinition[];
  // The accessible name of the group of tiles
  tilesLabel: string;
  // The local storage key the chosen tile is kept under
  settingKey: string;
}

const isStoredChoice = (value: unknown): value is string | null => value === null || typeof value === "string";

// An EntityDataGrid under a row of tiles, each counting the grid's entities that also meet the tile's
// own filters. Choosing a tile lists only those, and choosing it again lists them all. The choice is
// kept in the browser. The counts leave out the grid's search box and column filters. Every other
// prop is the grid's.
export default function CountTilesDataGrid({ tiles, tilesLabel, settingKey, ...gridProps }: CountTilesDataGridProps) {
  const { entityType, filters, childFilter, refreshToken, onRetry } = gridProps;
  const config = getEntityTypeConfig(entityType);
  const [ chosenKey, setChosenKey ] = useStoredSetting<string | null>(settingKey, null, isStoredChoice);
  const { counts, retry } = useEntityCounts({
    homepage: config && (gridProps.homepage ?? config.homepage), queries: tiles, filters, childFilter, refreshToken,
  });

  if (!config) {
    return <EntityDataGrid {...gridProps} />;
  }
  // A tile left out for want of a count cannot be chosen, so the grid does not filter by it
  const chosen = tiles.find(tile => tile.key === chosenKey && hasCountToShow(counts, tile.key));
  return (
    <Stack spacing={2}>
      <CountTiles tiles={tiles} counts={counts} label={tilesLabel} chosenKey={chosen?.key}
        onChoose={key => setChosenKey(key === chosen?.key ? null : key)} />
      <EntityDataGrid {...gridProps} filters={chosen ? combineFilters(filters ?? [], chosen.filters) : filters}
        onRetry={() => {
          retry();
          onRetry?.();
        }} />
    </Stack>
  );
}
