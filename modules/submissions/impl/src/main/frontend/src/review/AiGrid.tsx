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

import { useMemo, useState } from "react";

import { Box, Button, Chip, DialogContent, Link, Stack, Typography } from "@mui/material";
import {
  DataGridPro, GRID_TREE_DATA_GROUPING_FIELD, GridTreeDataGroupingCell, type GridGroupNode,
  type GridRenderCellParams, type GridSortModel,
} from "@mui/x-data-grid-pro";

import "@iap/frontend-commons/muiLicense";
import ResponsiveDialog from "@iap/frontend-commons/components/ResponsiveDialog";
import EntityGridToolbar from "@iap/frontend-commons/entityGrid/EntityGridToolbar";
import useColumnVisibility from "@iap/frontend-commons/entityGrid/useColumnVisibility";
import { useNarrowerThan } from "@iap/frontend-commons/useNarrowerThan";
import TagChip from "@iap/tags/TagChip";

import Composer, { kindChip } from "./Composer";
import { CARDS_BELOW, type CardColumn, WhereLink, cardOf } from "./IssuesGrid";
import NoteKindIcon from "./noteIcons";
import PolicyLine from "./PolicyLine";
import { kindInfo, SEVERITIES, type Nature, type ReviewNote } from "./reviewData";
import TeamAnswer from "./TeamAnswer";

import type { RiskReview } from "./ReviewPanel";

type Kind = "risk" | "contradiction" | "concern" | "dismissed" | "adopted";

interface AiRow {
  id: string;
  path: string[];
  kind: Kind;
  risk: string;
  severity: string;
  about: string;
  // The AI's read of a risk, or what one of its findings says
  finding: string;
  note?: ReviewNote;
}

const KIND_NAMES: Record<Kind, string> = {
  risk: "", contradiction: "Mismatch", concern: "Concern", dismissed: "Dismissed", adopted: "Raised as an issue",
};

// PRETOTYPE: what kind of finding a row is, as a chip in its kind's colour with its icon, as the notes' cards show it;
// one settled, quiet and grey, being done with
function FindingChip({ kind }: { kind: Kind }) {
  if (kind === "risk") {
    return null;
  }
  const noted = kind === "contradiction" ? "contradiction" : kind === "concern" ? "aiIssue" : undefined;
  return (
    <Chip
      size="small" variant="outlined" label={KIND_NAMES[kind]}
      icon={noted ? <NoteKindIcon kind={noted} /> : undefined}
      sx={theme => ({ "& .MuiChip-icon": { color: "inherit", fontSize: "1rem" },
        ...noted ? kindChip(theme, kindInfo(noted).mark) : { borderColor: "divider", color: "text.secondary" } })}
    />
  );
}

// PRETOTYPE. Everything the AI pre-review found, as a table: grouped by risk, each risk's row carrying the AI's read
// of it and folding over what it found under it, the answers the protocol contradicts and its concerns; or, not
// grouped, one list of findings across risks, to sort most serious first. Settled concerns show at the reviewer's
// asking, greyed. Concerns are made issues of or dismissed from their row, a dismissal taken back.
// PRETOTYPE: what an issue made of a finding starts as, for the reviewer to change before adding it
export interface PreparedIssue {
  text: string;
  severity?: string;
  topic?: string;
  nature?: Nature;
  citation?: string;
}

export default function AiGrid({ risks, grouped, settled, fitRows = false, about, onShow, onMakeIssue, onDismiss,
  onUndismiss, prepare, onShowIssue }: {
  risks: RiskReview[];
  grouped: boolean;
  settled: boolean;
  // As tall as its rows, rather than the height it is given
  fitRows?: boolean;
  about: (note: ReviewNote) => string;
  onShow: (note: ReviewNote) => void;
  onMakeIssue: (concern: ReviewNote, text: string, severity?: string, topic?: string, nature?: Nature,
    citation?: string) => Promise<void>;
  onDismiss: (concern: ReviewNote) => Promise<void>;
  onUndismiss: (concern: ReviewNote) => Promise<void>;
  // PRETOTYPE: the issue a finding makes, as it starts, changed in a dialog before it is added; and the way to it
  prepare: (concern: ReviewNote) => PreparedIssue;
  onShowIssue?: (concern: ReviewNote) => (() => void) | undefined;
}) {
  // PRETOTYPE: the finding being made into an issue, in the dialog; and those settled on this visit, kept in their
  // place as they were then, saying how, until the table is left
  const [ raising, setRaising ] = useState<ReviewNote>();
  const [ recent, setRecent ] = useState(new Map<string, AiRow>());
  const keep = (row: AiRow, kind: Kind) => setRecent(current => new Map([ ...current, [ row.id, { ...row, kind } ] ]));
  const computed: AiRow[] = useMemo(() => risks.flatMap(risk => {
    const label = risk.topic.label;
    const findings: AiRow[] = [
      ...risk.mismatches.map(mismatch => ({
        id: `${risk.topic.path}|${mismatch.evidence.id}`, path: [ label, mismatch.evidence.id ],
        kind: "contradiction" as const, risk: label, severity: "", about: mismatch.question,
        finding: `The form says ${mismatch.answer}; the protocol says ${mismatch.protocol}.`, note: mismatch.evidence,
      })),
      ...[ ...risk.aiOpen, ...settled ? risk.aiSettled : [] ].map(note => ({
        id: note.id, path: [ label, note.id ],
        kind: kindOf(note),
        risk: label, severity: note.severity ?? (note.nature === "suggestion" ? "" : "medium"), about: about(note),
        finding: note.suggestion ? `${note.text}\n\n${note.suggestion}` : note.text, note,
      })),
    ];
    const group: AiRow = { id: risk.topic.path, path: [ label ], kind: "risk", risk: label, severity: "", about: "",
      finding: risk.assessment ?? "" };
    // A risk the AI said nothing of is left out
    return grouped && (group.finding || findings.length > 0) ? [ group, ...findings ] : findings;
  }).reduce<AiRow[]>((all, row) => {
    // Not grouped, a contradiction several risks draw on is one row, naming all of them
    const same = grouped || row.kind !== "contradiction" ? undefined
      : all.find(one => one.kind === "contradiction" && one.note?.id === row.note?.id);
    if (same) {
      same.risk = `${same.risk}, ${row.risk}`;
      return all;
    }
    return [ ...all, row ];
  }, []), [ risks, grouped, settled, about ]);
  const rowOf = (note: ReviewNote) => computed.find(row => row.note?.id === note.id)
    ?? [ ...recent.values() ].find(row => row.note?.id === note.id);
  const rows = [ ...computed.map(row => recent.get(row.id) ?? row),
    ...[ ...recent.values() ].filter(row => !computed.some(one => one.id === row.id)) ];
  const makeIssue = (note: ReviewNote) => setRaising(note);
  const dismiss = async (note: ReviewNote) => {
    const row = rowOf(note);
    await onDismiss(note);
    if (row) {
      keep(row, "dismissed");
    }
  };
  const undismiss = async (note: ReviewNote) => {
    await onUndismiss(note);
    setRecent(current => new Map([ ...current ].filter(([ , row ]) => row.note?.id !== note.id)));
  };

  // Where the grid is too narrow for its columns, each finding is a card; grouped, each risk heads its findings
  const [ element, setElement ] = useState<HTMLDivElement | null>(null);
  const cards = useNarrowerThan(element, CARDS_BELOW);
  const [ visibility, setVisibility ] = useColumnVisibility("review/aiFindings");
  const [ sortModel, setSortModel ] = useState<GridSortModel>([ { field: "severity", sort: "asc" } ]);

  const columns: CardColumn<AiRow>[] = [
    ...grouped ? [] : [ { field: "risk", headerName: "Risk", width: 150, cardSlot: "caption" as const } ],
    {
      field: "severity", headerName: "Importance", width: 125,
      // How serious, and what kind of finding, lead the card
      cardSlot: "title",
      cardValue: row => (
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Severity row={row} />
          <FindingChip kind={row.kind} />
        </Stack>
      ),
      sortComparator: (a: string, b: string) => rank(a) - rank(b),
      renderCell: ({ row }) => <Severity row={row} />,
    },
    ...grouped ? [] : [ {
      field: "kind", headerName: "Finding", width: 150,
      valueFormatter: (value: Kind) => KIND_NAMES[value],
      renderCell: ({ row }: GridRenderCellParams<AiRow>) => <FindingChip kind={row.kind} />,
      cardSlot: "omit" as const,
    } ],
    {
      field: "about", headerName: "About", width: 170,
      renderCell: ({ row }) => row.note && (row.note.subjects.length > 0 || row.note.passage)
        ? <WhereLink text={row.about} onClick={() => row.note && onShow(row.note)} />
        : row.about,
      cardSlot: "caption",
      cardValue: row => row.note && (row.note.subjects.length > 0 || row.note.passage)
        ? <WhereLink text={row.about} variant="inherit" onClick={() => row.note && onShow(row.note)} />
        : row.about,
    },
    {
      field: "finding", headerName: "What the AI says", flex: 1, minWidth: 240, cardSlot: "body",
      renderCell: ({ row }) => (
        <Box sx={{ py: 0.25 }}>
          <Box sx={{ whiteSpace: "pre-wrap", ...row.kind === "risk" ? { color: "text.secondary" } : {} }}>{row.finding}</Box>
          {row.note && <PolicyLine note={row.note} />}
          {row.note && <TeamAnswer note={row.note} />}
        </Box>
      ),
      cardValue: row => (
        <Box>
          <Box sx={{ whiteSpace: "pre-wrap" }}>{row.finding}</Box>
          {row.note && <PolicyLine note={row.note} />}
          {row.note && <TeamAnswer note={row.note} />}
        </Box>
      ),
    },
    {
      field: "actions", headerName: "", width: 170, sortable: false, filterable: false, cardSlot: "actions",
      renderCell: ({ row }) => row.note && (
        <FindingActions kind={row.kind} note={row.note} onMakeIssue={makeIssue} onDismiss={dismiss}
          onUndismiss={undismiss} onShowIssue={onShowIssue} />
      ),
      cardValue: row => row.note && (
        <FindingActions onCard kind={row.kind} note={row.note} onMakeIssue={makeIssue} onDismiss={dismiss}
          onUndismiss={undismiss} onShowIssue={onShowIssue} />
      ),
    },
  ];


  // A column absent from the model is shown; the model's index type hides the undefined
  const shownColumns = columns.filter(column => (visibility[column.field] as boolean | undefined) !== false);
  // A risk's own card is its name and the AI's read of it
  const card = (row: AiRow) => (row.kind === "risk" ? (
    <Stack spacing={0.5} sx={{ py: 1, width: "100%" }}>
      <Typography variant="subtitle2" component="div">{row.risk}</Typography>
      {row.finding && <Typography variant="body2" sx={{ color: "text.secondary" }}>{row.finding}</Typography>}
    </Stack>
  ) : cardOf(row, shownColumns));
  // Grouped on cards, the findings stay under their risk, in the order the risks come
  const inOrder = grouped && cards;

  return (
    <Box ref={setElement} sx={{ width: "100%", height: fitRows ? undefined : "100%" }}>
      <DataGridPro
        rows={rows} columns={columns} density="compact" disableRowSelectionOnClick hideFooter autoHeight={fitRows}
        listView={cards} listViewColumn={{ field: "__card__", renderCell: ({ row }) => card(row) }}
        columnVisibilityModel={visibility} onColumnVisibilityModelChange={setVisibility}
        sortModel={inOrder ? [] : sortModel} onSortModelChange={setSortModel}
        treeData={grouped && !cards} getTreeDataPath={row => row.path} defaultGroupingExpansionDepth={-1}
        groupingColDef={{
          headerName: "Risk", width: 260,
          // A risk's row folds over its findings; a finding's says what kind it is
          // a risk with nothing under it, only its read, still says its name
          renderCell: (params: GridRenderCellParams<AiRow>) => {
            if (params.rowNode.type === "group") {
              const group = params as GridRenderCellParams<AiRow, unknown, unknown, GridGroupNode>;
              return <GridTreeDataGroupingCell {...group} />;
            }
            return params.row.kind === "risk"
              ? <Typography variant="body2" sx={{ pl: 4, fontWeight: "fontWeightMedium" }}>{params.row.risk}</Typography>
              : <Typography variant="caption" sx={{ pl: 4, color: "text.secondary" }}>{KIND_NAMES[params.row.kind]}</Typography>;
          },
        }}
        showToolbar slots={{ toolbar: EntityGridToolbar }}
        // Cards have no headers to sort by, so the toolbar has a sort menu instead
        slotProps={{ toolbar: { searchLabel: "Search what the AI found", showSortMenu: cards && !inOrder, sortModel,
          onSortModelChange: setSortModel, sortableColumns: shownColumns.filter(column => column.sortable !== false)
            .map(column => ({ field: column.field, headerName: column.headerName })) } }}
        getRowHeight={() => "auto"}
        getRowClassName={({ row }) => [ row.kind === "risk" ? "ai-risk" : "",
          row.kind === "dismissed" || row.kind === "adopted" ? "ai-settled" : "" ].join(" ")}
        initialState={{ pinnedColumns: { right: [ "actions" ] } }}
        localeText={{ noRowsLabel: "The AI found nothing to raise", noResultsOverlayLabel: "Nothing found matches" }}
        // Plain, as the issues are: the heading and the column say it is the AI's. A risk's row is shaded solid, so its
        // pinned cell still hides what scrolls under it
        sx={theme => {
          const { background } = (theme.vars ?? theme).palette;
          const shade = `color-mix(in srgb, ${background.default}, ${background.paper})`;
          return { bgcolor: "background.paper",
            "& .MuiDataGrid-cell": { py: 0.75, alignItems: "center" },
            "& .ai-risk": { bgcolor: shade },
            "& .ai-risk .MuiDataGrid-cell--pinnedRight": { "--DataGrid-t-cell-background-pinned": shade },
            "& .ai-settled": { color: "text.secondary", opacity: 0.75 },
            [`& [data-field="${GRID_TREE_DATA_GROUPING_FIELD}"]`]: { fontWeight: "fontWeightMedium" } };
        }}
      />
      {/* PRETOTYPE: the issue a finding makes, prepared from it, changed before it is added; the finding then stays
          where it was, saying so */}
      {raising && (
        <ResponsiveDialog open width="sm" title="Raise as an issue" withCloseButton onClose={() => setRaising(undefined)}>
          <DialogContent>
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
              Prepared from what the AI found. Change anything before adding it.
            </Typography>
            <Composer
              kinds={[ "issue" ]} initialText={prepare(raising).text} initialSeverity={prepare(raising).severity}
              initialTopic={prepare(raising).topic} initialNature={prepare(raising).nature}
              initialCitation={prepare(raising).citation} about={raising.question ? [ raising.question ] : []}
              saveLabel="Add issue" onCancel={() => setRaising(undefined)}
              onSave={async (_kind, text, severity, topic, nature, citation) => {
                const row = rowOf(raising);
                await onMakeIssue(raising, text, severity, topic, nature, citation);
                if (row) {
                  keep(row, "adopted");
                }
                setRaising(undefined);
              }}
            />
          </DialogContent>
        </ResponsiveDialog>
      )}
    </Box>
  );
}

// How serious a finding is, as the AI said, or that it is only a suggestion
function Severity({ row }: { row: AiRow }) {
  if (row.severity) {
    return <TagChip tags={[ row.severity ]} category="severity" />;
  }
  return row.note?.nature === "suggestion" ? <TagChip tags={[ "suggestion" ]} category="issue-kind" /> : null;
}

function rank(severity: string): number {
  const at = SEVERITIES.indexOf(severity as typeof SEVERITIES[number]);
  return at < 0 ? SEVERITIES.length : at;
}

function kindOf(note: ReviewNote): Kind {
  if (!note.settled) {
    return "concern";
  }
  return note.settled === "dismissed" ? "dismissed" : "adopted";
}

// What can be done with a finding, from its row: a concern made an issue of or dismissed, a dismissal taken back
function FindingActions({ kind, note, onCard = false, onMakeIssue, onDismiss, onUndismiss, onShowIssue }: {
  kind: Kind;
  // On a card, side by side
  onCard?: boolean;
  note: ReviewNote;
  onMakeIssue: (concern: ReviewNote) => void;
  onDismiss: (concern: ReviewNote) => Promise<void>;
  onUndismiss: (concern: ReviewNote) => Promise<void>;
  onShowIssue?: (concern: ReviewNote) => (() => void) | undefined;
}) {
  const showIssue = kind === "adopted" ? onShowIssue?.(note) : undefined;
  return (
    <Stack direction={onCard ? "row" : "column"} sx={onCard ? { gap: 1.5, alignItems: "center" }
      : { alignItems: "flex-end", width: "100%", gap: 0.75 }}>
      {(kind === "concern" || kind === "contradiction") && (
        <>
          <Button size="small" variant="outlined" sx={{ whiteSpace: "nowrap" }} onClick={() => onMakeIssue(note)}>
            Raise as an issue
          </Button>
          <Link component="button" variant="body2" onClick={() => void onDismiss(note)}>Dismiss</Link>
        </>
      )}
      {kind === "dismissed" && (
        <Link component="button" variant="body2" onClick={() => void onUndismiss(note)}>Undo</Link>
      )}
      {showIssue && <Link component="button" variant="body2" onClick={showIssue}>Show it</Link>}
    </Stack>
  );
}
