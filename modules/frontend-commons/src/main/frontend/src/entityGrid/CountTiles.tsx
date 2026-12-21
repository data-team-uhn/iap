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

import { Box } from "@mui/material";

import CountTile from "./CountTile";
import { type CountQuery, type EntityCounts, hasCountToShow } from "./useEntityCounts";

// One tile: what it is called, and which entities it counts
export interface TileDefinition extends CountQuery {
  label: string;
  // Tints the tile while its count is above zero, for a state that waits on the person looking
  warning?: boolean;
}

// A row of tiles, each showing the count of one query. A tile that could not be counted is left
// out, and so is the whole row when no tile is left.
export default function CountTiles({ tiles, counts, label, chosenKey, onChoose }: {
  tiles: TileDefinition[];
  counts: EntityCounts;
  // The accessible name of the group of tiles
  label: string;
  // The key of the chosen tile, if any
  chosenKey?: string;
  onChoose: (key: string) => void;
}) {
  const shown = tiles.filter(tile => hasCountToShow(counts, tile.key));
  if (shown.length === 0) {
    return null;
  }
  return (
    <Box role="group" aria-label={label} sx={{ display: "grid", gap: 1.5,
      gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: `repeat(${shown.length}, minmax(0, 1fr))` } }}>
      { shown.map(tile => {
        const count = counts.state === "counted" ? counts.counts[tile.key] : undefined;
        return (
          <CountTile key={tile.key} label={tile.label} count={count?.total} approximate={count?.approximate}
            warning={tile.warning} chosen={tile.key === chosenKey} onChoose={() => onChoose(tile.key)} />
        );
      }) }
    </Box>
  );
}
