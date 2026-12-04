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
// The PDF viewer: it opens a document, marks passages in it, and can compare it with an older version.
// The work is done by hooks. This file holds the session's state, joins the hooks, and hands what they give
// to ViewerBody, which lays it out.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { ChangesMenu } from "./ComparisonControls";
import { getMarkPage, getMarksKey, isUnmarkable, NO_MARKS } from "./marksModel";
import { getFileName, PASSAGES, type DocumentSearch, type MarkName } from "./pdfViewerModel";
import { PlainViewer } from "./plainViewer";
import { getNearestShown, type RevisionChange } from "./revisionDiffModel";
import { getTextAnchor } from "./textAnchor";
import { useComparedVersions } from "./useComparedVersions";
import { useComparison } from "./useComparison";
import { useMarkPlaces } from "./useMarkPlaces";
import { usePdfDocument } from "./usePdfDocument";
import { usePdfView } from "./usePdfView";
import { useSelectedText } from "./useSelectedText";
import ViewerBody from "./ViewerBody";
import ViewerPlacement from "./ViewerPlacement";

import type { Mark, MarkSpan, TextAnchor } from "./marksModel";

export interface PdfViewerProps {
  // The URL of the PDF to open.
  url: string;
  // The page to open at, counting from 1. When absent, the document opens at the selected mark's page, if
  // it has one, or else at the first page. A different page given later takes the reader there.
  page?: number;
  // The passages to mark, in the order to list them. Those that cannot be marked are listed last. A quote
  // is searched for from its own page to the end, then from the first page. Spans are placed where they
  // say. New marks equal to the last ones given are not searched for again. An id names the same mark from
  // one render to the next, and the person's choice of a mark is kept by its id.
  marks: Mark[];
  // The id of the selected mark. The viewer takes the reader to it once it is found, and again each time
  // the caller selects another. When it is absent or not among the marks, the mark the person last chose
  // stays selected. Until they choose one, it is the first mark not yet known to be impossible to mark.
  selectedMarkId?: string;
  // Called with the id of each mark the person selects, in the document or beside it.
  onSelectMark?: (id: string) => void;
  // Called with the anchor of the text the person selected in the document, when they press the Comment
  // button under it. Without it, the viewer offers no Comment button.
  onAnnotate?: (anchor: TextAnchor) => void;
  // PRETOTYPE: the highlighter, offered as a toggle in the toolbar. While it is on, selecting text highlights
  // it: the selection's anchor is given at once, with no note attached and nothing else offered. Clicking a
  // highlight, whether it is on or off, offers to write about it or to remove it. The caller keeps the
  // highlights and gives them among `marks`, as anchored marks `isHighlight` tells apart; they are marked on
  // the document but never listed beside it, and never selected by default.
  highlighter?: {
    isHighlight: (mark: Mark) => boolean;
    onHighlight: (anchor: TextAnchor) => void;
    onWrite: (id: string) => void;
    onRemove: (id: string) => void;
  };
  // PRETOTYPE: what the button under a selected passage says; Comment when absent
  annotateLabel?: string;
  // What to show under a passage, such as the comments on it, given the mark and whether it is selected.
  // Give the same function on every render, such as one from useCallback, or the passages are drawn again
  // each time a search counts its matches.
  renderMarkDetails?: (mark: Mark, selected: boolean) => ReactNode;
  // PRETOTYPE: how many lines a passage not selected keeps of its quote and of its details beside the document
  condensedMarks?: (mark: Mark) => { quote: number; details?: number } | undefined;
  // What the marks are called where the viewer counts and steps through them, such as comments ("Comment
  // 3 of 12"). Passages when absent. Changes are always called changes, and counted separately. The text a
  // mark covers is still called a passage, as in "Show the passage on page 2".
  markName?: MarkName;
  // The viewer's title. When absent, it is the PDF's file name.
  title?: string;
  // An older version of the document to compare it with. The changes between them are marked, as marks of a
  // kind of their own, and listed with the passages while this version is shown alone. The label goes above
  // the older version when the two are shown side by side. When given another older version later, the
  // viewer compares with that one, and the reader stays where they are in this one.
  compareWith?: { url: string; label?: string };
  // What this version is called above it when shown beside the older one, such as "Version 3". "Newer
  // version" when absent.
  label?: string;
  // PRETOTYPE: shown plain, in a page that already names the document: without the title row and its buttons, and
  // on the page's own surface
  plain?: boolean;
  // PRETOTYPE: how wide the passages beside the document are, sized by dragging the edge between the two
  listWidth?: number;
  onListWidth?: (width: number) => void;
  // PRETOTYPE: what heads each passage beside the document in place of the page it is on
  markHeading?: (mark: Mark) => ReactNode;
  markHeadingActions?: (mark: Mark) => ReactNode;
  // PRETOTYPE: what to say of a passage not found, in place of "not found in this document", where the caller knows
  // why, such as its text having changed since an older version it was written on
  describeUnfound?: (mark: Mark) => ReactNode;
  // PRETOTYPE: told the changes a comparison shows, each time they change, as for saying what changed in a passage
  onChanges?: (changes: RevisionChange[]) => void;
  // PRETOTYPE: compare with the older version given, to tell the changes, without showing them or offering the menu
  hideChanges?: boolean;
  // PRETOTYPE: told when the reader turns the changes off, or on again, in the menu of a plain viewer that compares;
  // without it, the menu has no Off
  onHideChanges?: (hidden: boolean) => void;
  // PRETOTYPE: shown among other parts of one scrolling page, which reaching the document's ends scrolls on
  embedded?: boolean;
  // PRETOTYPE: offers to download the document, saved under this file name
  downloadName?: string;
  // PRETOTYPE: what ends the line heading the document's own column, such as a button to write about the document
  leadEnd?: ReactNode;
  // PRETOTYPE: what heads the document's own column, beside the passages, such as the title of the page it is on
  lead?: ReactNode;
  // PRETOTYPE: a column of the page's own to list the passages in, however wide the viewer; null while it lists
  // another's, when the viewer lists none
  listContainer?: HTMLElement | null;
  // PRETOTYPE: the passages shown one at a time above the document, as on a phone, however wide the viewer; or, not
  // listed, only marked on it
  stackMarks?: boolean;
  marksListed?: boolean;
  // PRETOTYPE: which marks are listed, all the others only marked on the document, as a note being written alone
  listMark?: (mark: Mark) => boolean;
  // PRETOTYPE: searched from outside, by a search covering more than this document, instead of its own search
  // field. A new query is looked for from the page shown; each new step goes to the next match, or the previous
  // one. What the search finds is told back.
  search?: { query: string; step: number; previous: boolean };
  onSearch?: (search: DocumentSearch) => void;
  // An element for the viewer to fill, with a button to pop it out into a dialog. The element needs a
  // height of its own. Without a container, the viewer opens in a dialog. While it is null, as a ref is
  // before React attaches it, the viewer shows nothing.
  container?: HTMLElement | null;
  onClose: () => void;
}

// Opens a PDF, finds the passages given in it, and marks them. A passage that cannot be found does not
// stop the document opening. When given an older version, the viewer also marks what changed, either beside
// the older version or on this one alone.
export default function PdfViewer(props: PdfViewerProps) {
  // Keyed by URL, so another document starts with nothing left from the last one. Another page of the same
  // document only moves the reader, who keeps the zoom and the search.
  return (
    <PlainViewer.Provider value={Boolean(props.plain)}>
      <PdfViewerSession key={props.url} {...props} />
    </PlainViewer.Provider>
  );
}

// PRETOTYPE: no changes, the same list each render, as told when nothing is compared
const NO_CHANGES: RevisionChange[] = [];

// Holds the open document and the reader's place in it above the placement, so both survive the viewer
// moving between its container and the dialog.
function PdfViewerSession(props: PdfViewerProps) {
  const { url, page, selectedMarkId, onSelectMark, onAnnotate, renderMarkDetails, title, container, onClose } = props;
  const { compareWith, highlighter } = props;
  // PRETOTYPE: whether the highlighter is on, as the toolbar toggle sets it
  const [highlighting, setHighlighting] = useState(false);
  // PRETOTYPE: whether the chosen highlight's actions were dismissed by a press outside them. Choosing a
  // mark again, as clicking the highlight does, shows them again.
  const [actionsDismissed, setActionsDismissed] = useState(false);
  const marksKey = getMarksKey(props.marks);
  const callerMarks = useMemo(() => JSON.parse(marksKey) as Mark[], [marksKey]);
  const [chosenId, setChosenId] = useState<string | undefined>(undefined);
  // The mark last reported to the caller. When the caller then selects it, the reader stays where they are.
  const reportedId = useRef<string | undefined>(undefined);
  // The mark the caller last selected. A change to the marks does not move the reader to it again.
  const followedId = useRef<string | undefined>(undefined);
  const { pdf, openError, retry } = usePdfDocument(url);
  const comparing = useComparison(compareWith?.url, pdf);
  // PRETOTYPE: the changes shown, told to the caller once the versions are compared, none when there is no comparison
  const { onChanges } = props;
  const shownChanges = comparing === undefined ? NO_CHANGES
    : comparing.state.status === "compared" ? comparing.changes : undefined;
  useEffect(() => {
    if (shownChanges) {
      onChanges?.(shownChanges);
    }
  }, [ shownChanges, onChanges ]);
  // PRETOTYPE: a plain viewer's caller chooses whether to compare, so a comparison it is given is not left off
  const { plain } = props;
  const comparedView = comparing?.view;
  const setComparedView = comparing?.setView;
  useEffect(() => {
    if (plain && comparedView === "off") {
      setComparedView?.("unified");
    }
  }, [ plain, comparedView, setComparedView ]);
  // PRETOTYPE: compared all the same, for what the caller says of passages that changed, but drawn as no comparison
  const drawn = props.hideChanges ? undefined : comparing;
  // PRETOTYPE: hidden so, the menu stays, at Off, to show them again as the reader chooses
  const { onHideChanges } = props;
  const hiddenMenu = plain && props.hideChanges && comparing && onHideChanges ? (
    <ChangesMenu
      view="off" shownView="off" strict={comparing.strict} onStrictChange={comparing.setStrict}
      minor={undefined} count={undefined} narrow={false}
      onViewChange={chosen => {
        if (chosen !== "off") {
          comparing.setView(chosen);
          onHideChanges(false);
        }
      }}
    />
  ) : undefined;
  const changes = drawn?.changes;
  const changeIds = useMemo(() => new Set(changes?.map(change => change.id)), [changes]);
  const markName = props.markName ?? PASSAGES;
  const changeMarks = drawn?.newerMarks ?? NO_MARKS;
  const marks = useMemo(
    () => (changeMarks.length === 0 ? callerMarks : [ ...callerMarks, ...changeMarks ]),
    [callerMarks, changeMarks],
  );
  const { places, read } = useMarkPlaces(pdf, marks);
  // PRETOTYPE: a highlight is never selected by default, so its actions show only when the person clicks it
  const choosable = highlighter === undefined ? marks : marks.filter(mark => !highlighter.isHighlight(mark));
  const firstMarkable = choosable.find(mark => !isUnmarkable(places[mark.id]));
  // When the change the person chose is then left out as a minor change, the shown change nearest to it is
  // selected instead.
  const allChanges = drawn?.state.status === "compared" ? drawn.state.changes : undefined;
  const chosenLeftOut = chosenId !== undefined && !marks.some(mark => mark.id === chosenId);
  const nearestId = !chosenLeftOut || allChanges === undefined || changes === undefined
    ? undefined
    : getNearestShown(allChanges, changes, chosenId)?.id;
  const selectedId = [ selectedMarkId, chosenId, nearestId ].find(id => marks.some(mark => mark.id === id))
    ?? (firstMarkable ?? choosable.at(0))?.id;
  const select = useCallback((id: string) => {
    reportedId.current = id;
    setChosenId(id);
    setActionsDismissed(false);
    onSelectMark?.(id);
  }, [onSelectMark]);
  const selectedMark = marks.find(mark => mark.id === selectedId);
  const view = usePdfView(pdf, {
    page: page ?? (selectedMark === undefined ? undefined : getMarkPage(selectedMark)),
    marks,
    places,
    selectedId,
    onSelectMark: id => {
      select(id);
      versions.followSelection(id);
    },
  });
  const versions = useComparedVersions(drawn, view, { selectedId, select, changeIds });
  // PRETOTYPE: a search from outside, once the document is open
  const outside = props.search;
  const { onSearch } = props;
  const opened = view.pageCount !== undefined;
  const { find: findHere, findNext: findHereNext, findPrevious: findHerePrevious, search: foundHere } = view;
  // Only a query that changed is looked for: searching, even for nothing, stops taking the reader to a mark
  const searched = useRef("");
  useEffect(() => {
    if (opened && outside !== undefined && outside.query !== searched.current) {
      searched.current = outside.query;
      findHere(outside.query);
    }
  }, [ opened, outside?.query, findHere ]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepped = useRef(outside?.step ?? 0);
  useEffect(() => {
    if (outside !== undefined && outside.step !== stepped.current) {
      stepped.current = outside.step;
      if (outside.previous) {
        findHerePrevious();
      } else {
        findHereNext();
      }
    }
  }, [ outside?.step, outside?.previous, findHereNext, findHerePrevious ]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    onSearch?.(foundHere);
  }, [ foundHere, onSearch ]);
  const { showMark, lead } = versions;
  const selectedText = useSelectedText(view.shown,
    onAnnotate !== undefined || (highlighter !== undefined && highlighting));
  const { dismiss } = selectedText;
  const readAnchor = pdf === undefined ? undefined : async (spans: MarkSpan[]) => {
    const pages = await Promise.all(spans.map(span => pdf.getPageTextWithLines(span.page)));
    return getTextAnchor(spans, page => pages[spans.findIndex(span => span.page === page)]);
  };
  // Passes the selected text on as an anchor, then clears the selection so the mark the caller makes of it
  // shows.
  const annotate = readAnchor === undefined || onAnnotate === undefined
    ? undefined
    : async (spans: MarkSpan[]) => {
      onAnnotate(await readAnchor(spans));
      dismiss();
      document.getSelection()?.removeAllRanges();
    };
  // PRETOTYPE: the selection made a highlight, as offered beside the Comment button while the highlighter is off
  const highlightSelection = readAnchor === undefined || highlighter === undefined
    ? undefined
    : async (spans: MarkSpan[]) => {
      highlighter.onHighlight(await readAnchor(spans));
      dismiss();
      document.getSelection()?.removeAllRanges();
    };
  // PRETOTYPE: while the highlighter is on, the selection becomes a highlight as soon as it settles, with
  // nothing else offered
  const settledSpans = highlighter !== undefined && highlighting ? selectedText.selected?.spans : undefined;
  useEffect(() => {
    if (settledSpans === undefined || settledSpans.length === 0 || readAnchor === undefined) {
      return;
    }
    void readAnchor(settledSpans).then(anchor => {
      highlighter?.onHighlight(anchor);
      dismiss();
      document.getSelection()?.removeAllRanges();
    });
  }, [settledSpans]); // eslint-disable-line react-hooks/exhaustive-deps
  // PRETOTYPE: the actions on the highlight the person clicked, whether the highlighter is on or off:
  // writing about its passage, or removing it. They go where its passage was found.
  const chosenHighlight = highlighter !== undefined && selectedMark !== undefined
    && highlighter.isHighlight(selectedMark) ? selectedMark : undefined;
  const chosenPlace = chosenHighlight === undefined ? undefined : places[chosenHighlight.id];
  const highlightActions = highlighter !== undefined && chosenHighlight !== undefined && !actionsDismissed
    && chosenPlace?.status === "found"
    ? {
      spans: chosenPlace.spans,
      onWrite: () => highlighter.onWrite(chosenHighlight.id),
      onRemove: () => highlighter.onRemove(chosenHighlight.id),
      onDismiss: () => setActionsDismissed(true),
    }
    : undefined;
  // Another page the caller asks for takes the reader there once the document is shown. The page asked
  // for first is where the document opens. Asking for no page moves nothing, and the same page asked for
  // after it moves the reader again. A mark the caller selects at the same time wins, because its effect
  // runs after this one.
  const askedPage = useRef(page);
  const { shown: newerShown, showPage: showNewerPage } = view;
  useEffect(() => {
    if (newerShown === undefined || page === askedPage.current) {
      return;
    }
    askedPage.current = page;
    if (page !== undefined) {
      showNewerPage(page);
      lead("newer");
    }
  }, [newerShown, page, showNewerPage, lead]);
  // Takes the reader to each mark the caller selects, unless it is the one the person just chose.
  useEffect(() => {
    if (selectedMarkId === followedId.current || !marks.some(mark => mark.id === selectedMarkId)) {
      return;
    }
    followedId.current = selectedMarkId;
    if (selectedMarkId !== undefined && selectedMarkId !== reportedId.current) {
      showMark(selectedMarkId);
    }
    // The report is used up, whether the caller echoed it or selected another mark. The caller selecting
    // that mark again later moves the reader to it.
    reportedId.current = undefined;
  }, [selectedMarkId, marks, showMark]);
  // The caller's details go under its own marks, not under the changes, which it does not know of.
  const details = useMemo(() => {
    if (changeIds.size === 0 || renderMarkDetails === undefined) {
      return renderMarkDetails;
    }
    return (mark: Mark, selected: boolean) => (changeIds.has(mark.id) ? undefined : renderMarkDetails(mark, selected));
  }, [changeIds, renderMarkDetails]);
  const titleId = useId();

  return (
    <ViewerPlacement
      container={container}
      width={drawn === undefined ? "lg" : "xl"}
      titleId={titleId}
      onClose={onClose}
    >
      {({ placeButton, inDialog }) => (
        <ViewerBody
          titleId={titleId}
          title={title ?? getFileName(url)}
          marks={marks}
          markName={markName}
          places={places}
          pagesRead={read}
          selectedId={selectedId}
          onSelect={select}
          openError={openError}
          onRetry={retry}
          view={versions.newerView}
          renderMarkDetails={details}
          selectedText={selectedText}
          onAnnotate={annotate}
          highlighter={highlighter === undefined ? undefined : {
            on: highlighting,
            onToggle: setHighlighting,
            onHighlight: highlightSelection,
            actions: highlightActions,
          }}
          changeIds={changeIds}
          comparison={drawn === undefined
            ? undefined
            : { ...drawn, olderView: versions.olderView, olderLabel: compareWith?.label, newerLabel: props.label }}
          placeButton={placeButton}
          searchedOutside={outside !== undefined}
          annotateLabel={props.annotateLabel}
          condensedMarks={props.condensedMarks}
          listWidth={props.listWidth}
          onListWidth={props.onListWidth}
          markHeading={props.markHeading}
          markHeadingActions={props.markHeadingActions}
          lead={props.lead}
          leadEnd={props.leadEnd}
          listContainer={props.listContainer} stackMarks={props.stackMarks} marksListed={props.marksListed}
          listMark={props.listMark}
          describeUnfound={props.describeUnfound}
          changesMenu={hiddenMenu}
          onChangesOff={onHideChanges && (() => onHideChanges(true))}
          edgeToEdge={inDialog}
          embedded={props.embedded}
          download={props.downloadName === undefined ? undefined : { url, name: props.downloadName }}
          onClose={onClose}
        />
      )}
    </ViewerPlacement>
  );
}
