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

import { Alert, Box, Stack } from "@mui/material";

import { useAuthenticatedFetch } from "../reLogin";
import { useStoredSetting } from "../useStoredSetting";
import CountTile from "./CountTile";
import EntityDataGrid, { type EntityDataGridProps } from "./EntityDataGrid";
import { countEntities, type PropertyFilter } from "./pagination";
import { getEntityTypeConfig } from "./registry";

// One tile over the grid: what it is called, and which entities it counts.
export interface CountedTile {
  // Tells the tile from the others, and is what the browser remembers when it is chosen
  key: string;
  label: string;
  // Which entities the tile counts, and the grid lists while it is chosen. They replace the grid's own `filters`, so
  // they repeat any of those that still apply.
  filters: PropertyFilter[];
  // Tints the tile while it counts any
  warning?: boolean;
}

// `rows` is left out, since the tiles count what is on the server
interface CountTilesDataGridProps extends Omit<EntityDataGridProps, "rows"> {
  tiles: CountedTile[];
  // The accessible name of the group of tiles
  tilesLabel: string;
  // The local storage key the chosen tile is kept under, such as "iap.dashboard.submissions.standing"
  settingKey: string;
  // Called once the tiles are counted, or cannot be
  onCounted?: () => void;
}

const isTileKey = (value: unknown): value is string | null => value === null || typeof value === "string";

// An EntityDataGrid under a row of tiles, each counting some of its entities. Choosing a tile lists only the entities
// it counts, and choosing it again lists them all. The choice is kept in the browser. Every other prop is the grid's.
function CountTilesDataGrid({ tiles, tilesLabel, settingKey, onCounted, ...gridProps }: CountTilesDataGridProps) {
  const { entityType, filters, childFilter, refreshToken } = gridProps;
  const homepage = gridProps.homepage ?? getEntityTypeConfig(entityType)?.homepage;
  const doFetch = useAuthenticatedFetch();
  const [ chosenKey, setChosenKey ] = useStoredSetting<string | null>(settingKey, null, isTileKey);
  // By tile key: undefined until counted, null when they cannot be
  const [ counts, setCounts ] = useState<Record<string, number> | null>();

  // The tiles may be new objects on every render, so the effect depends on their content, not their identity
  const countedKey = JSON.stringify([ tiles, childFilter ]);
  useEffect(() => {
    if (homepage === undefined) {
      return undefined;
    }
    let current = true;
    Promise.all(tiles.map(async tile => [ tile.key,
      (await countEntities(doFetch, { homepage, filters: tile.filters, childFilter })).total ] as const))
      .then(read => current && setCounts(Object.fromEntries(read)))
      // A failed recount keeps the earlier counts
      .catch(() => current && setCounts(earlier => earlier ?? null));
    return () => {
      current = false;
    };
  }, [ doFetch, homepage, countedKey, refreshToken ]);

  const settled = counts !== undefined;
  useEffect(() => {
    if (settled) {
      onCounted?.();
    }
  }, [ settled, onCounted ]);

  if (homepage === undefined) {
    return <Alert severity="error">Unknown entity type: {entityType}</Alert>;
  }

  // Without counts there are no tiles, so no choice either: nothing would show it or undo it
  const chosen = counts === null ? undefined : tiles.find(tile => tile.key === chosenKey);
  return (
    <Stack spacing={2}>
      {/* Shown before they are counted, so that they do not push the grid down later */}
      { counts !== null && (
        <Box role="group" aria-label={tilesLabel} sx={{ display: "grid", gap: 1.5, gridTemplateColumns: {
          xs: "repeat(2, minmax(0, 1fr))", sm: `repeat(${tiles.length}, minmax(0, 1fr))` } }}>
          { tiles.map(tile => (
            <CountTile key={tile.key} label={tile.label} count={counts?.[tile.key]} warning={tile.warning}
              chosen={tile === chosen} onChoose={() => setChosenKey(tile === chosen ? null : tile.key)} />
          )) }
        </Box>
      ) }
      <EntityDataGrid {...gridProps} filters={chosen?.filters ?? filters} />
    </Stack>
  );
}

export default CountTilesDataGrid;
