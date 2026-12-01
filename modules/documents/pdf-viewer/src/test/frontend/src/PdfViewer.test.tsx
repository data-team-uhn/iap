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
// Tests of the PDF viewer on a single document: finding and marking passages, moving around, searching and
// commenting. PDF.js is replaced by the stand-in in pdfjs.fixture, whose document has three pages with
// QUOTE on the second. It lays nothing out, so the viewer is narrow unless a test widens it with stubLayout.
import { useState, type ReactElement } from "react";

import { ThemeProvider } from "@mui/material/styles";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { OVER_MARK_CLASS } from "@iap/documents-pdf-viewer/markLayer";
import type { Mark, MarkKind, MarkSpan } from "@iap/documents-pdf-viewer/marksModel";
import PdfViewer, { type PdfViewerProps } from "@iap/documents-pdf-viewer/PdfViewer";
import { readPageFonts } from "@iap/documents-pdf-viewer/textLayerFonts";
import { SETTLE_TIME } from "@iap/documents-pdf-viewer/useSelectedText";
import { appTheme } from "@iap/frontend-commons/appTheme";

import {
  ANNOTATION_EDITOR_TYPE,
  createPdfjsError,
  FindState,
  FONT_NAME,
  fakePdf,
  FakeWorker,
  getDrawnMarks,
  LINK_TARGET,
  MATCH_TOP,
  QUOTE,
  stubDocumentFetch,
  stubLayout,
} from "./pdfjs.fixture";

vi.mock("pdfjs-dist", async () => (await import("./pdfjs.fixture")).createPdfjsModule());
vi.mock("pdfjs-dist/web/pdf_viewer.mjs", async () => (await import("./pdfjs.fixture")).createViewerModule());
// Without fonts to measure, as in jsdom, the text stays as PDF.js laid it out. One test gives it some.
vi.mock("@iap/documents-pdf-viewer/textLayerFonts", async importOriginal => ({
  ...await importOriginal<typeof import("@iap/documents-pdf-viewer/textLayerFonts")>(),
  readPageFonts: vi.fn(),
}));
vi.mock("@iap/frontend-commons/assetManager", async () => ({
  getAssetURL: (await import("./pdfjs.fixture")).getAssetURL,
}));

const URL = "/content/pdfs/prc-memo.pdf";
const FOUND = /^The passage is marked on page \d+\.$/;
const ASSISTANT_MARK = "iap-mark iap-mark-assistant selected";

function withTheme(element: ReactElement): ReactElement {
  return <ThemeProvider theme={appTheme} defaultMode="light">{element}</ThemeProvider>;
}

// The viewer's props for `show`. Unless `marks` is given, the viewer gets one mark made of `quote` and
// `markedBy`. It is looked for from the page the viewer opens at, page 1 unless `page` is given.
type ShowProps = Partial<PdfViewerProps> & { quote?: string; markedBy?: MarkKind };

function createViewer({ quote = QUOTE, markedBy = "assistant", ...props }: ShowProps, onClose: () => void) {
  const page = "page" in props ? props.page : 1;
  const marks = [ { id: "passage", quote, page, kind: markedBy } ];
  return withTheme(<PdfViewer url={URL} page={page} marks={marks} onClose={onClose} {...props} />);
}

// Shows the viewer. Gives back its onClose mock, and a rerender that changes the props given.
function show(props: ShowProps = {}) {
  const onClose = vi.fn();
  const { rerender, unmount } = render(createViewer(props, onClose));
  return {
    onClose,
    unmount,
    rerender: (next: ShowProps) => rerender(createViewer({ ...props, ...next }, onClose)),
  };
}

// The passage as shown, rather than the hidden copy that measures it.
function getPassage(text: string) {
  return screen.getByText(text, { ignore: "[aria-hidden=true], [aria-hidden=true] *" });
}

function getFrame() {
  return screen.getByRole("region", { name: "Document" });
}

function getStatus() {
  return screen.getByRole("status");
}

// The latest viewer PDF.js was asked to build.
function getViewer() {
  const viewer = fakePdf.viewers.at(-1);
  if (viewer === undefined) {
    throw new Error("No viewer was built");
  }
  return viewer;
}

// The page's own font, loaded, and twice as wide as the generic one.
const LOADED_FONTS = {
  loaded: new Set([ FONT_NAME ]),
  measure: (text: string, family: string) => text.length * (family.startsWith(`"${FONT_NAME}"`) ? 2 : 1),
};

// The font family of each piece of text on a page, without the quotes the browser may drop.
function getFontFamilies(page: number): string[] {
  return Array.from(getFrame().querySelectorAll<HTMLElement>(`[data-page-number="${page}"] .textLayer span`))
    .map(span => span.style.fontFamily.replaceAll("\"", ""));
}

// The containers a test made for the viewer, removed after each test.
const places: HTMLDivElement[] = [];

function createPlace(): HTMLDivElement {
  const place = document.createElement("div");
  document.body.append(place);
  places.push(place);
  return place;
}

describe("PdfViewer", () => {
  beforeEach(() => {
    stubDocumentFetch();
    stubLayout();
    vi.stubGlobal("Worker", FakeWorker);
  });

  afterEach(() => {
    // Unmounted before the stand-in is reset, so this test's teardown does not count in the next.
    cleanup();
    places.splice(0).forEach(place => place.remove());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.mocked(readPageFonts).mockReset();
    fakePdf.reset();
  });

  describe("in a dialog", () => {
    it("opens at the page given and moves to the passage, marked and in view", async () => {
      show();

      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
      expect(getFrame().scrollTop).toBe(MATCH_TOP);
      expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ] });
      expect(screen.getByRole("button", { name: "Show the passage on page 2" }))
        .toHaveAccessibleDescription(`“${QUOTE}”`);
      expect(screen.queryByRole("button", { name: "Show the whole passage" })).not.toBeInTheDocument();
    });

    it("cuts a passage running past three lines short, with a button showing all of it", async () => {
      // jsdom lays nothing out. Five client rects make the passage run over five lines.
      vi.spyOn(HTMLSpanElement.prototype, "getClientRects").mockReturnValue({ length: 5 } as DOMRectList);
      show();
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));

      const more = screen.getByRole("button", { name: "Show the whole passage" });
      expect(more).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByRole("button", { name: "Show the passage on page 2" }))
        .toHaveAccessibleDescription(`“${QUOTE}”`);

      await userEvent.click(more);

      expect(screen.getByRole("button", { name: "Show less of the passage" }))
        .toHaveAttribute("aria-expanded", "true");
    });

    it("keeps the note under a passage cut short inside the button that goes to the passage", async () => {
      vi.spyOn(HTMLSpanElement.prototype, "getClientRects").mockReturnValue({ length: 5 } as DOMRectList);
      show();
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      await userEvent.click(screen.getByRole("button", { name: "Next page" }));

      const toPassage = screen.getByRole("button", { name: "Show the passage on page 2" });
      expect(toPassage).toHaveTextContent("found on page 2");
      await userEvent.click(toPassage);

      expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    });

    it("on a phone, cuts a passage running past one line to one row, with its page and a button", async () => {
      // A phone-width screen, and a passage running over two lines.
      vi.stubGlobal("matchMedia", (media: string) => ({
        media,
        matches: media.includes("max-width"),
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      vi.spyOn(HTMLSpanElement.prototype, "getClientRects").mockReturnValue({ length: 2 } as DOMRectList);
      show();
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));

      expect(screen.getByRole("button", { name: "Show the passage on page 2" })).toHaveTextContent("p. 2");
      await userEvent.click(screen.getByRole("button", { name: "Show the whole passage" }));

      expect(screen.getByRole("button", { name: "Show the passage on page 2" })).toHaveTextContent("found on page 2");
      // The layout changed around the button, and the button kept the focus.
      expect(screen.getByRole("button", { name: "Show less of the passage" })).toHaveFocus();
    });

    it("is named after the file when no title is given", () => {
      show();
      expect(screen.getByRole("dialog", { name: "prc-memo.pdf" })).toBeInTheDocument();
    });

    it("is named after the title given", () => {
      show({ title: "PRC memo" });
      expect(screen.getByRole("dialog", { name: "PRC memo" })).toBeInTheDocument();
    });

    it("shows the passage it looks for", () => {
      show();
      expect(getPassage(`“${QUOTE}”`)).toBeInTheDocument();
    });

    it("shows a passage that came in quotation marks without doubling them", async () => {
      show({ quote: `“${QUOTE}”` });
      expect(getPassage(`“${QUOTE}”`)).toBeInTheDocument();
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
    });

    it("does nothing with a file dropped on the document, and leaves other drags alone", async () => {
      show();
      await screen.findByText("Page 2 of 3");
      const files = { types: [ "Files" ] };

      // fireEvent gives false for an event whose default was prevented
      expect(fireEvent.dragOver(getFrame(), { dataTransfer: files })).toBe(false);
      expect(fireEvent.drop(getFrame(), { dataTransfer: files })).toBe(false);
      expect(fireEvent.drop(getFrame(), { dataTransfer: { types: [ "text/plain" ] } })).toBe(true);
    });

    it("has PDF.js edit nothing, open links in a new tab, and search on from the pages in view", async () => {
      show();
      await screen.findByText("Page 2 of 3");

      expect(getViewer().annotationEditorMode).toBe(ANNOTATION_EDITOR_TYPE.DISABLE);
      expect(getViewer().linkService.externalLinkTarget).toBe(LINK_TARGET.BLANK);
      expect(getViewer().findController?.onIsPageVisible).toBeDefined();
    });

    it("fits the page to the frame, with no borders around it", async () => {
      show();
      await screen.findByText("Page 2 of 3");
      expect(getViewer().currentScaleValue).toBe("page-width");
      expect(getViewer().removePageBorders).toBe(true);
    });

    it("stops scrolling at the document's ends, rather than going on to scroll what holds it", () => {
      show();
      expect(getFrame()).toHaveStyle({ overscrollBehavior: "contain" });
    });

    it("marks the passage in the colour of whoever marked it", async () => {
      show({ markedBy: "annotation" });

      await waitFor(() => expect(getDrawnMarks(getFrame()))
        .toEqual({ 2: [ "iap-mark iap-mark-annotation selected" ] }));
    });

    it("takes the reader to a passage on a page not drawn yet, and marks it once drawn", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", "Foreword.", QUOTE ];
      fakePdf.drawShownPageOnly = true;
      show();

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 4: [ ASSISTANT_MARK ] }));
      expect(await screen.findByText("Page 4 of 4")).toBeInTheDocument();
      expect(getFrame().scrollTop).toBe(MATCH_TOP);
    });

    it("leaves the reader where they scrolled by hand while the passage was looked for", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", "Foreword.", QUOTE ];
      fakePdf.holdTextFrom = 4;
      show();
      await screen.findByText("Page 1 of 4");
      await waitFor(() => expect(fakePdf.releaseText).toBeDefined());

      fireEvent.wheel(getFrame());
      act(() => fakePdf.releaseText?.());

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 4: [ ASSISTANT_MARK ] }));
      expect(getFrame().scrollTop).toBe(0);
      expect(screen.getByText("Page 1 of 4")).toBeInTheDocument();
    });

    it("leaves the reader where they scrolled by hand while the passage the caller selected was looked for", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", "Foreword.", QUOTE ];
      fakePdf.holdTextFrom = 4;
      show({ selectedMarkId: "passage" });
      await screen.findByText("Page 1 of 4");
      await waitFor(() => expect(fakePdf.releaseText).toBeDefined());

      fireEvent.wheel(getFrame());
      act(() => fakePdf.releaseText?.());

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 4: [ ASSISTANT_MARK ] }));
      expect(getFrame().scrollTop).toBe(0);
      expect(screen.getByText("Page 1 of 4")).toBeInTheDocument();
    });

    it.each([
      [ "a key scrolling it", { key: "ArrowDown" }, 0 ],
      [ "no key that does not scroll it, such as Tab", { key: "Tab" }, MATCH_TOP ],
      [ "no key with Ctrl, such as Ctrl+C", { key: "c", ctrlKey: true }, MATCH_TOP ],
    ])("leaves the reader where they were for %s while the passage was looked for", async (_, key, scrolled) => {
      fakePdf.pages = [ "Cover.", "Contents.", "Foreword.", QUOTE ];
      fakePdf.holdTextFrom = 4;
      show();
      await screen.findByText("Page 1 of 4");
      await waitFor(() => expect(fakePdf.releaseText).toBeDefined());

      fireEvent.keyDown(getFrame(), key);
      act(() => fakePdf.releaseText?.());

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 4: [ ASSISTANT_MARK ] }));
      await waitFor(() => expect(getFrame().scrollTop).toBe(scrolled));
    });

    it("finds a passage broken across two pages, and marks both parts", async () => {
      fakePdf.pages = [
        "Cover page of the document.",
        "The memo covers new volunteers. Volunteers who, on a casual basis,\nPage 2 of 3",
        "Volunteer guidelines\nassist from time to time. They may require a check.",
      ];
      show();

      await waitFor(() => expect(getStatus()).toHaveTextContent("The passage is marked on pages 2 and 3."));
      expect(screen.getByRole("button", { name: "Show the passage on pages 2 and 3" }))
        .toHaveTextContent("found on pages 2–3");
      expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
      expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ], 3: [ ASSISTANT_MARK ] });
    });

    it("still finds the passage when the text of another page cannot be read", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", QUOTE ];
      fakePdf.unreadable = [ 2 ];
      show();

      await waitFor(() => expect(getStatus()).toHaveTextContent("The passage is marked on page 3."));
    });

    it("looks from the page given onwards, then from the start", async () => {
      fakePdf.pages = [ QUOTE, "Contents.", "The end." ];
      show({ page: 3 });

      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    });

    it("opens at the first page when none is given, or the one given is not in the document", async () => {
      fakePdf.pages = [ "Contents.", "More contents.", "The end." ];
      show({ page: 9 });

      expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    });

    it.each([ 0, 2.5 ])("opens at the first page when given %s, which is no page's number", async page => {
      fakePdf.pages = [ "Contents.", "More contents.", "The end." ];
      show({ page });

      expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    });

    it("says when the passage is not in the document, and stays at the page given", async () => {
      show({ page: 3, quote: "A sentence that is nowhere in the document." });

      await waitFor(() => expect(getStatus())
        .toHaveTextContent("The passage is not in this document."));
      expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    });

    it("says when the document has no text to search, as with a scan", async () => {
      fakePdf.pages = [ "", " ", "" ];
      show();

      await waitFor(() => expect(getStatus()).toHaveTextContent("This document has no text to search."));
    });

    it("does not look for a passage too short to find", async () => {
      show({ quote: "Yes" });

      expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
      expect(getStatus()).toHaveTextContent("The passage is too short to look for.");
      expect(getDrawnMarks(getFrame())).toEqual({});
    });
  });

  describe("moving around", () => {
    it("sets a page's text in the font the page is drawn with as soon as the text is there", async () => {
      vi.mocked(readPageFonts).mockReturnValue(LOADED_FONTS);
      show();

      await waitFor(() => {
        const families = getFontFamilies(2);
        expect(families).not.toHaveLength(0);
        expect(families).toEqual(families.map(() => `${FONT_NAME}, sans-serif`));
      });
    });

    it("sets a page's text in the font the page is drawn with, and draws its marks again", async () => {
      show();
      // A passage can be found before its page's text is drawn. Its mark waits for that text.
      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ] }));
      const drawn = getFrame().querySelector("[data-mark-id]");
      vi.mocked(readPageFonts).mockReturnValue(LOADED_FONTS);

      act(() => getViewer().eventBus.dispatch("pagerendered", { pageNumber: 2 }));

      await waitFor(() => expect(drawn?.isConnected).toBe(false));
      expect(getFontFamilies(2)).toEqual(getFontFamilies(2).map(() => `${FONT_NAME}, sans-serif`));
      expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ] });
    });

    it("goes to another page given for the same document, without opening it again", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", QUOTE ];
      const { rerender } = show({ page: 1, quote: "Yes" });
      await screen.findByText("Page 1 of 3");

      rerender({ page: 3 });

      expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
      expect(fakePdf.opened).toBe(1);
    });

    it("leaves the reader where they are for a page given later that is not in the document", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", QUOTE ];
      const { rerender } = show({ page: 1, quote: "Yes" });
      await screen.findByText("Page 1 of 3");

      rerender({ page: 1.5 });
      rerender({ page: 4 });

      expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    });

    it("goes to a page asked for again once no page was asked for", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", QUOTE ];
      const { rerender } = show({ page: 3, quote: "Yes" });
      await screen.findByText("Page 3 of 3");
      await userEvent.click(screen.getByRole("button", { name: "Previous page" }));

      rerender({ page: undefined });
      rerender({ page: 3 });

      expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
    });

    it("takes the reader to a mark the caller selects together with its page", async () => {
      fakePdf.pages = [ "Cover.", "Contents.", "Foreword.", QUOTE ];
      fakePdf.holdTextFrom = 4;
      const { rerender } = show({ page: 1 });
      await screen.findByText("Page 1 of 4");
      await waitFor(() => expect(fakePdf.releaseText).toBeDefined());
      fireEvent.wheel(getFrame());

      rerender({ page: 4, selectedMarkId: "passage" });
      act(() => fakePdf.releaseText?.());

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 4: [ ASSISTANT_MARK ] }));
      await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
    });

    it("goes from page to page, and not past either end", async () => {
      show();
      await screen.findByText("Page 2 of 3");

      await userEvent.click(screen.getByRole("button", { name: "Next page" }));
      expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
      expect(getStatus()).toHaveTextContent("The passage is marked on page 2.");

      await userEvent.click(screen.getByRole("button", { name: "Previous page" }));
      await userEvent.click(screen.getByRole("button", { name: "Previous page" }));
      expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    });

    it("leaves the reader on the page they went to when the passage is found later", async () => {
      fakePdf.pages = [ "Contents.", "More contents.", QUOTE ];
      fakePdf.holdText = true;
      show();
      await screen.findByText("Page 1 of 3");

      await userEvent.click(screen.getByRole("button", { name: "Next page" }));
      act(() => fakePdf.releaseText?.());

      await waitFor(() => expect(getStatus()).toHaveTextContent("The passage is marked on page 3."));
      expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
      expect(getFrame().scrollTop).toBe(0);
    });

    it("goes back to the passage from the passage's line", async () => {
      show();
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      await userEvent.click(screen.getByRole("button", { name: "Next page" }));
      getFrame().scrollTop = 0;

      await userEvent.click(screen.getByRole("button", { name: "Show the passage on page 2" }));

      expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
      expect(getFrame().scrollTop).toBe(MATCH_TOP);
    });

    it("zooms in and out, and fits the page to the frame again", async () => {
      show();
      await screen.findByText("Page 2 of 3");

      await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(getViewer().currentScaleValue).toBe("2");
      await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      expect(getViewer().currentScaleValue).toBe("0.5");
      await userEvent.click(screen.getByRole("button", { name: "Fit to width" }));
      expect(getViewer().currentScaleValue).toBe("page-width");
    });

    it("leaves the reader where they are when zooming, rather than taking them back to the passage", async () => {
      show();
      await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
      getFrame().scrollTop = 100;

      await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));

      expect(getFrame().scrollTop).toBe(100);
    });

    describe("when the frame changes width", () => {
      // The viewer sees a size change only through a ResizeObserver, and jsdom never resizes anything. This
      // stand-in keeps each callback for resize() to call.
      const observers: ResizeObserverCallback[] = [];

      beforeEach(() => {
        vi.stubGlobal("ResizeObserver", class {
          constructor(callback: ResizeObserverCallback) {
            observers.push(callback);
          }

          observe(): void {
            // resize() calls every callback instead.
          }

          disconnect(): void {
            // Nothing to disconnect.
          }
        });
      });

      afterEach(() => {
        observers.splice(0);
      });

      // Gives the frame a new width, tells the observers, and waits for the next animation frame.
      async function resize(width: number) {
        Object.defineProperty(getFrame(), "offsetWidth", { value: width, configurable: true });
        act(() => observers.forEach(observer => observer([], {} as ResizeObserver)));
        await act(() => new Promise(resolve => requestAnimationFrame(resolve)));
      }

      it("fits the page to the frame's new width", async () => {
        show();
        await screen.findByText("Page 2 of 3");
        fakePdf.scales = [];

        await resize(900);

        expect(fakePdf.scales).toEqual([ "page-width" ]);
      });

      it("keeps a zoom the reader chose, and fits again once asked to", async () => {
        show();
        await screen.findByText("Page 2 of 3");
        await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
        fakePdf.scales = [];

        await resize(900);
        expect(fakePdf.scales).toEqual([]);

        await userEvent.click(screen.getByRole("button", { name: "Fit to width" }));
        await resize(600);
        expect(fakePdf.scales).toEqual([ "page-width", "page-width" ]);
      });

      it("leaves the page alone when only the frame's height changes", async () => {
        show();
        await screen.findByText("Page 2 of 3");
        await resize(900);
        fakePdf.scales = [];

        await resize(900);

        expect(fakePdf.scales).toEqual([]);
      });
    });

    it("shows a spinner in the frame while the document opens, until its pages are laid out", async () => {
      fakePdf.holdPages = true;
      show();

      expect(screen.getByRole("progressbar", { name: "Opening the document" })).toBeInTheDocument();
      await waitFor(() => expect(fakePdf.releasePages).toBeDefined());
      expect(screen.getByRole("progressbar", { name: "Opening the document" })).toBeInTheDocument();

      act(() => fakePdf.releasePages?.());

      await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    });

    it("offers no page or zoom controls before the document opens", () => {
      vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
      show();

      expect(getStatus()).toHaveTextContent("Opening the document…");
      expect(screen.queryByRole("button", { name: /Show the passage/ })).not.toBeInTheDocument();
      for (const name of [ "Previous page", "Next page", "Zoom out", "Fit to width", "Zoom in" ]) {
        expect(screen.getByRole("button", { name })).toBeDisabled();
      }
    });
  });

  describe("when the document cannot be opened", () => {
    it("says why the file could not be fetched, and opens it on retry", async () => {
      stubDocumentFetch(404);
      show();

      expect(await screen.findByText("The document could not be opened")).toBeInTheDocument();
      expect(screen.getByText(/could not be found on the server/)).toBeInTheDocument();
      expect(getStatus()).toBeEmptyDOMElement();

      stubDocumentFetch();
      await userEvent.click(screen.getByRole("button", { name: "Retry" }));

      expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
      expect(screen.queryByText("The document could not be opened")).not.toBeInTheDocument();
    });

    it("asks the person to sign in again when the session has ended", async () => {
      stubDocumentFetch(401);
      show();

      expect(await screen.findByText("Your session has expired. Sign in again, then retry.")).toBeInTheDocument();
    });

    it("shows no spinner once the document could not be opened", async () => {
      stubDocumentFetch(404);
      show();

      expect(await screen.findByText("The document could not be opened")).toBeInTheDocument();
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });

    it("says when the file is not a PDF it can read", async () => {
      fakePdf.openFailure = createPdfjsError("InvalidPDFException", "Invalid PDF structure.");
      show();

      expect(await screen.findByText("The document could not be opened")).toBeInTheDocument();
      expect(screen.getByText(
        "This file is not a PDF that can be read. It may be damaged, or be another kind of file.",
      )).toBeInTheDocument();
    });

    it("says when the PDF is protected by a password", async () => {
      fakePdf.openFailure = createPdfjsError("PasswordException", "No password given");
      show();

      expect(await screen.findByText("This PDF is protected by a password, so it cannot be shown here."))
        .toBeInTheDocument();
    });

    it("passes on what PDF.js says about any other failure", async () => {
      fakePdf.openFailure = createPdfjsError("UnknownErrorException", "Worker was destroyed");
      show();

      expect(await screen.findByText("Something went wrong: Worker was destroyed")).toBeInTheDocument();
    });

    it("has PDF.js use its own fonts, and tells it where they and its other data are", async () => {
      show();
      await screen.findByText("Page 2 of 3");

      expect(fakePdf.openOptions[0]).toMatchObject({
        useSystemFonts: false,
        standardFontDataUrl: "/libs/iap/resources/pdfjs-dist/standard_fonts.0123456789abcdef.data/",
        wasmUrl: "/libs/iap/resources/pdfjs-dist/wasm.0123456789abcdef.data/",
        cMapUrl: "/libs/iap/resources/pdfjs-dist/cmaps.0123456789abcdef.data/",
        iccUrl: "/libs/iap/resources/pdfjs-dist/iccs.0123456789abcdef.data/",
      });
    });

    it("leaves PDF.js without a folder the build did not publish", async () => {
      fakePdf.unpublished = [ "pdfjs-dist.iccs" ];
      show();
      await screen.findByText("Page 2 of 3");

      expect(fakePdf.openOptions[0]).not.toHaveProperty("iccUrl");
      expect(fakePdf.openOptions[0]).toHaveProperty("wasmUrl");
    });

    it("hands every document the same worker", async () => {
      fakePdf.openFailure = createPdfjsError("InvalidPDFException", "Invalid PDF structure.");
      show();
      await screen.findByText("The document could not be opened");

      fakePdf.openFailure = undefined;
      await userEvent.click(screen.getByRole("button", { name: "Retry" }));
      await screen.findByText("Page 2 of 3");

      expect(fakePdf.workers).toHaveLength(2);
      expect(fakePdf.workers[1]).toBe(fakePdf.workers[0]);
    });

    it("runs PDF.js in a module worker started from PDF.js's own worker script", async () => {
      show();
      await screen.findByText("Page 2 of 3");

      const { port } = fakePdf.workers[0] as { port: FakeWorker };
      expect(port).toBeInstanceOf(FakeWorker);
      expect(port.url.href).toContain("pdfjs-dist/build/pdf.worker.min.mjs");
      expect(port.options).toEqual({ type: "module" });
    });
  });

  describe("closing", () => {
    it("closes from its own button", async () => {
      const { onClose } = show();

      await userEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(onClose).toHaveBeenCalled();
    });

    it("closes on Escape", async () => {
      const { onClose } = show();

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });

    it("lets go of the document once it is gone", async () => {
      const { unmount } = show();
      await screen.findByText("Page 2 of 3");
      const viewer = getViewer();

      unmount();

      expect(viewer.doc).toBeNull();
      expect(viewer.abortSignal?.aborted).toBe(true);
      expect(fakePdf.destroyedTasks).toBe(1);
    });

    it("stops reading the document's text once closed", async () => {
      fakePdf.holdText = true;
      const { unmount } = show();
      await screen.findByText("Page 1 of 3");

      unmount();
      await act(async () => fakePdf.releaseText?.());

      expect(fakePdf.textReads).toEqual([ 1 ]);
    });

    it("stops opening the document when closed before it opens", async () => {
      let answer: ((response: Response) => void) | undefined;
      vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => {
        answer = resolve;
      })));
      const { unmount } = show();
      await waitFor(() => expect(answer).toBeDefined());

      unmount();
      answer?.(new Response(new ArrayBuffer(8)));
      await act(() => Promise.resolve());

      expect(fakePdf.opened).toBe(0);
    });
  });

  describe("in a container", () => {
    it("shows in the container given, rather than in a dialog", async () => {
      const place = createPlace();
      show({ container: place });

      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      expect(within(place).getByRole("heading", { name: "prc-memo.pdf" })).toBeInTheDocument();
      expect(within(place).getByRole("region", { name: "Document" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Pop back in" })).not.toBeInTheDocument();
    });

    it("fits the page to the frame's width less a margin on either side, room for its shadow", async () => {
      show({ container: createPlace() });
      await screen.findByText("Page 2 of 3");
      expect(getViewer().currentScaleValue).toBe("page-width");
      const frame = screen.getByRole("region", { name: "Document" });
      const native = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");
      Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 500 });
      try {
        expect(frame.clientWidth).toBe(484);
      } finally {
        if (native) {
          Object.defineProperty(Element.prototype, "clientWidth", native);
        }
      }
    });

    it("waits for a container that is not there yet, without a dialog in the meantime", async () => {
      const place = createPlace();
      const { rerender } = show({ container: null });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Document" })).not.toBeInTheDocument();

      rerender({ container: place });

      await waitFor(() => expect(within(place).getByRole("status")).toHaveTextContent(FOUND));
    });

    it("pops out into a dialog where the reader was, without opening the document again", async () => {
      const place = createPlace();
      show({ container: place });
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));

      const dialog = screen.getByRole("dialog", { name: "prc-memo.pdf" });
      expect(place).toBeEmptyDOMElement();
      await waitFor(() => expect(fakePdf.hashes).toEqual([ "page=2&zoom=2,0,0" ]));
      expect(fakePdf.viewers[0]?.abortSignal?.aborted).toBe(true);
      expect(getViewer().container).toBe(within(dialog).getByRole("region", { name: "Document" }));
      expect(getViewer().currentScaleValue).toBe("2");
      expect(within(dialog).getByText("Page 2 of 3")).toBeInTheDocument();
      expect(fakePdf.opened).toBe(1);
    });

    it("marks the passage again once popped out, without scrolling the reader to it", async () => {
      const place = createPlace();
      show({ container: place });
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ] }));
      expect(getStatus()).toHaveTextContent(FOUND);
      expect(getFrame().scrollTop).toBe(0);
      // Pages 1 and 2 were read once, as far as the passage, and not again for the dialog.
      expect(fakePdf.textReads).toEqual([ 1, 2 ]);
    });

    it("keeps the reader on the page they went to when popping out", async () => {
      const place = createPlace();
      show({ container: place });
      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      await userEvent.click(screen.getByRole("button", { name: "Next page" }));

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));

      await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ] }));
      expect(getStatus()).toHaveTextContent("The passage is marked on page 2.");
      expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    });

    it("still takes the reader to the passage when popped out before the document was shown", async () => {
      const place = createPlace();
      fakePdf.holdPages = true;
      show({ container: place });
      await waitFor(() => expect(fakePdf.releasePages).toBeDefined());

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));
      await waitFor(() => expect(fakePdf.viewers).toHaveLength(2));
      act(() => fakePdf.releasePages?.());

      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
      expect(getFrame().scrollTop).toBe(MATCH_TOP);
    });

    it("returns focus to the button that pops it out, once back in place", async () => {
      const place = createPlace();
      show({ container: place });
      await screen.findByText("Page 2 of 3");

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));
      await userEvent.click(screen.getByRole("button", { name: "Pop back in" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Pop out" })).toHaveFocus());

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.getByRole("button", { name: "Pop out" })).toHaveFocus());
    });

    it("closes on Escape once its container is gone, even popped out", async () => {
      const place = createPlace();
      const { onClose, rerender } = show({ container: place });
      await screen.findByText("Page 2 of 3");
      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));

      rerender({ container: undefined });
      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });

    it("pops back in from its button or on Escape, and closes from Close", async () => {
      const place = createPlace();
      const { onClose } = show({ container: place });
      await screen.findByText("Page 2 of 3");

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));
      await userEvent.click(screen.getByRole("button", { name: "Pop back in" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(within(place).getByRole("region", { name: "Document" })).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(within(place).getByRole("region", { name: "Document" })).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("button", { name: "Pop out" }));
      await userEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("with no passages", () => {
    it("shows the document alone", async () => {
      render(withTheme(<PdfViewer url={URL} marks={[]} onClose={vi.fn()} />));

      expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
      expect(getStatus()).toBeEmptyDOMElement();
      expect(screen.queryByRole("button", { name: /Show the passage/ })).not.toBeInTheDocument();
      expect(getDrawnMarks(getFrame())).toEqual({});
    });
  });

  describe("with several passages", () => {
    const TEXTS = [ "The memo, its cover and title.", QUOTE, "The schedule continues for one year." ];
    const MARKS: Mark[] = [
      { id: "missing", quote: "A sentence that is nowhere in the document.", kind: "assistant" },
      { id: "volunteers", quote: TEXTS[1], kind: "assistant" },
      { id: "schedule", quote: TEXTS[2], kind: "annotation" },
    ];

    // Shows the viewer with MARKS, and gives back its onSelectMark mock.
    function showMarks(props: Partial<PdfViewerProps> = {}) {
      const onSelectMark = vi.fn();
      render(withTheme(<PdfViewer url={URL} marks={MARKS} onSelectMark={onSelectMark} onClose={vi.fn()} {...props} />));
      return onSelectMark;
    }

    it("outlines the selected mark in the dark scheme as in the light one, since the page stays light", async () => {
      render(
        <ThemeProvider theme={appTheme} defaultMode="dark">
          <PdfViewer url={URL} marks={MARKS} onClose={vi.fn()} />
        </ThemeProvider>,
      );

      await waitFor(() => expect(getFrame().querySelector(".iap-mark-assistant.selected")).not.toBeNull());
      const selected = getFrame().querySelector(".iap-mark-assistant.selected");
      // #76506F, the shade the light scheme writes the assistant's colour in
      expect(selected === null ? "" : getComputedStyle(selected).outlineColor).toBe("rgb(118, 80, 111)");
    });

    // A point on every mark the fake layout draws, whatever its page.
    const AT_MARK = { clientX: 50, clientY: MATCH_TOP + 10 };

    async function clickMark() {
      await userEvent.pointer({ keys: "[MouseLeft]", target: getFrame(), coords: AT_MARK });
    }

    beforeEach(() => {
      fakePdf.pages = [ ...TEXTS ];
    });

    describe("in a narrow viewer", () => {
      it("shows one passage at a time above the document, starting with the first found", async () => {
        showMarks();

        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
        expect(screen.getByText("1 of 3")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Previous passage" })).toBeDisabled();
        expect(getPassage(`“${QUOTE}”`)).toBeInTheDocument();
        expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
        expect(getFrame().scrollTop).toBe(MATCH_TOP);
        expect(screen.queryByRole("list", { name: "Passages" })).not.toBeInTheDocument();
      });

      it("steps to the next passage, selecting it and taking the reader to it", async () => {
        const onSelectMark = showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));

        expect(getStatus()).toHaveTextContent("Passage 2 of 3 is marked on page 3.");
        expect(onSelectMark).toHaveBeenCalledWith("schedule");
        expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
        expect(getDrawnMarks(getFrame())).toEqual({
          2: [ "iap-mark iap-mark-assistant" ],
          3: [ "iap-mark iap-mark-annotation selected" ],
        });

        await userEvent.click(screen.getByRole("button", { name: "Previous passage" }));

        expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2.");
        expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
      });

      it("keeps the focus on the step button pressed as the next passage is shown", async () => {
        showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));
        expect(screen.getByRole("button", { name: "Next passage" })).toHaveFocus();

        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));
        expect(screen.getByRole("button", { name: "Previous passage" })).toHaveFocus();
      });

      it("ends with the passages that cannot be marked", async () => {
        showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));
        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));

        expect(getStatus()).toHaveTextContent("Passage 3 of 3 is not in this document.");
        expect(screen.getByRole("button", { name: "Next passage" })).toBeDisabled();
      });

      it("opens at the passage the caller selected", async () => {
        showMarks({ selectedMarkId: "schedule" });

        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 2 of 3 is marked on page 3."));
        expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
      });

      it("selects the first passage found when the one the caller selected is not among them", async () => {
        showMarks({ selectedMarkId: "removed" });

        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
      });

      describe("swiped by touch", () => {
        beforeEach(() => {
          // jsdom has neither `matchMedia` nor `animate`.
          vi.stubGlobal("matchMedia", (media: string) => ({
            media,
            matches: false,
            addListener: () => undefined,
            removeListener: () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
          }));
          Element.prototype.animate = vi.fn();
        });

        // Moves a finger across the card from its count, to the right for a positive distance.
        function swipe(across: number) {
          const card = screen.getByText(/^\d of 3$/);
          const at = (clientX: number) => ({ pointerType: "touch", pointerId: 1, clientX, clientY: 10 });
          fireEvent.pointerDown(card, at(200));
          fireEvent.pointerMove(card, at(200 + across));
          fireEvent.pointerUp(card, at(200 + across));
        }

        it("steps through the passages as its controls do, as far as the ends", async () => {
          const onSelectMark = showMarks();
          await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

          swipe(100);
          expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2.");

          swipe(-100);
          expect(getStatus()).toHaveTextContent("Passage 2 of 3 is marked on page 3.");
          expect(onSelectMark).toHaveBeenCalledWith("schedule");
          expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();

          swipe(-100);
          swipe(-100);
          expect(getStatus()).toHaveTextContent("Passage 3 of 3 is not in this document.");

          swipe(100);
          expect(getStatus()).toHaveTextContent("Passage 2 of 3 is marked on page 3.");
        });
      });
    });

    describe("in a wide viewer", () => {
      beforeEach(() => {
        stubLayout({ elementWidth: 1000 });
      });

      it("lists the passages beside the document, the ones found taking the reader to them", async () => {
        showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        const passages = within(screen.getByRole("list", { name: "Passages" })).getAllByRole("listitem");
        expect(passages.map(passage => passage.textContent)).toEqual([
          `“${QUOTE}”found on page 2`,
          `“${TEXTS[2]}”found on page 3`,
          "“A sentence that is nowhere in the document.”not found in this document",
        ]);
        expect(screen.getByRole("button", { name: "Show passage 1 on page 2" }))
          .toHaveAttribute("aria-current", "true");
        expect(screen.queryByText("1 of 3")).not.toBeInTheDocument();
      });

      it("names the passages, counting and stepping through them, as the caller calls the marks", async () => {
        showMarks({ markName: { one: "comment", many: "comments" } });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Comment 1 of 3 is marked on page 2."));

        expect(screen.getByText("Comment 1 of 3")).toBeInTheDocument();
        const list = screen.getByRole("list", { name: "Comments" });
        expect(within(list).getByRole("button", { name: "Show comment 1 on page 2" })).toBeInTheDocument();
        expect(within(list).getByRole("button", { name: "Select comment 3" })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Next comment" }));
        expect(screen.getByText("Comment 2 of 3")).toBeInTheDocument();
      });

      it("says above the list which passage is selected of how many, stepping through them", async () => {
        const onSelectMark = showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
        expect(screen.getByText("Passage 1 of 3")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Previous passage" })).toBeDisabled();

        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));

        expect(screen.getByText("Passage 2 of 3")).toBeInTheDocument();
        expect(getStatus()).toHaveTextContent("Passage 2 of 3 is marked on page 3.");
        expect(onSelectMark).toHaveBeenCalledWith("schedule");
        expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Show passage 2 on page 3" }))
          .toHaveAttribute("aria-current", "true");
      });

      it("selects a passage that was not found, for it to be read whole", async () => {
        showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        await userEvent.click(screen.getByRole("button", { name: "Select passage 3" }));

        expect(screen.getByRole("button", { name: "Select passage 3" })).toHaveAttribute("aria-current", "true");
        expect(getStatus()).toHaveTextContent("Passage 3 of 3 is not in this document.");
      });

      it("tells a screen reader which passages are not in the document", async () => {
        showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        expect(screen.getByRole("button", { name: "Select passage 3" }))
          .toHaveAccessibleDescription(/not found in this document/);
        expect(screen.getByRole("button", { name: "Show passage 1 on page 2" }))
          .not.toHaveAccessibleDescription(/found on page/);
      });

      it("names both pages of a passage broken across them", async () => {
        fakePdf.pages = [ "The memo. Volunteers who, on a casual basis,", "assist from time to time.", TEXTS[2] ];
        showMarks();

        expect(await screen.findByRole("button", { name: "Show passage 1 on pages 1 and 2" })).toBeInTheDocument();
      });

      it("still lists the passages when the document cannot be opened", async () => {
        stubDocumentFetch(404);
        showMarks();

        expect(await screen.findByText("The document could not be opened")).toBeInTheDocument();
        const passages = within(screen.getByRole("list", { name: "Passages" })).getAllByRole("listitem");
        expect(passages[0]).toHaveTextContent(/^“A sentence that is nowhere in the document\.”$/);
      });

      it("selects a passage from the list and takes the reader to it", async () => {
        const onSelectMark = showMarks();
        await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
        getFrame().scrollTop = 0;

        await userEvent.click(screen.getByRole("button", { name: "Show passage 2 on page 3" }));

        expect(onSelectMark).toHaveBeenCalledWith("schedule");
        expect(screen.getByRole("button", { name: "Show passage 2 on page 3" }))
          .toHaveAttribute("aria-current", "true");
        expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
        expect(getFrame().scrollTop).toBe(MATCH_TOP);
      });
    });

    describe("with what the caller shows with each passage", () => {
      // A text field standing for a comment box, labelled with its mark and whether that mark is selected.
      const renderMarkDetails = (mark: Mark, selected: boolean) => (
        <input aria-label={`About ${mark.id}${selected ? ", selected" : ""}`} />
      );

      it("shows it under each passage listed, saying which is selected", async () => {
        stubLayout({ elementWidth: 1000 });
        showMarks({ renderMarkDetails });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        const passages = within(screen.getByRole("list", { name: "Passages" })).getAllByRole("listitem");
        expect(within(passages[0]).getByRole("textbox", { name: "About volunteers, selected" })).toBeInTheDocument();
        expect(within(passages[1]).getByRole("textbox", { name: "About schedule" })).toBeInTheDocument();
        expect(within(passages[0]).getByRole("button", { name: "Show passage 1 on page 2" }))
          .not.toContainElement(within(passages[0]).getByRole("textbox"));
      });

      it("keeps each passage listed whole, the list scrolling rather than squeezing them", async () => {
        stubLayout({ elementWidth: 1000 });
        showMarks({ renderMarkDetails });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        for (const passage of within(screen.getByRole("list", { name: "Passages" })).getAllByRole("listitem")) {
          expect(passage).toHaveStyle({ flexShrink: "0" });
        }
      });

      it("shows it under the passage on the card above the document in a narrow viewer", async () => {
        showMarks({ renderMarkDetails });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        expect(screen.getByRole("textbox", { name: "About volunteers, selected" })).toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: /About schedule/ })).not.toBeInTheDocument();
      });

      it("cuts what it shows short under the passages listed but the one selected", async () => {
        stubLayout({ elementWidth: 1000 });
        showMarks({ renderMarkDetails });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        const under = (name: string) => screen.getByRole("textbox", { name }).parentElement!;
        expect(under("About volunteers, selected")).not.toHaveStyle({ overflowY: "hidden" });
        expect(under("About schedule")).toHaveStyle({ overflowY: "hidden" });

        await userEvent.click(screen.getByRole("button", { name: "Show passage 2 on page 3" }));
        expect(under("About volunteers")).toHaveStyle({ overflowY: "hidden" });
        expect(under("About schedule, selected")).not.toHaveStyle({ overflowY: "hidden" });
      });

      it("starts what it shows under a passage not selected from its top again once the focus leaves", async () => {
        stubLayout({ elementWidth: 1000 });
        showMarks({ renderMarkDetails });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
        const field = screen.getByRole("textbox", { name: "About schedule" });

        act(() => field.focus());
        // As the browser scrolls it to show the focus.
        field.parentElement!.scrollTop = 40;
        act(() => field.blur());

        expect(field.parentElement!.scrollTop).toBe(0);
      });

      describe("on the card above the document", () => {
        // A long comment with a Reply button.
        const renderComment = (mark: Mark) => (
          <div>
            <p>{`A long comment on ${mark.id}`}</p>
            <button type="button">{`Reply on ${mark.id}`}</button>
          </div>
        );

        // Makes what is shown under the passage run past the height it is cut to.
        function runLong(shown: HTMLElement) {
          Object.defineProperty(shown, "clientHeight", { value: 60 });
          Object.defineProperty(shown, "scrollHeight", { value: 200 });
          fireEvent.scroll(shown);
        }

        it("cuts it short, one button showing all of it", async () => {
          showMarks({ renderMarkDetails: renderComment, markName: { one: "comment", many: "comments" } });
          await waitFor(() => expect(getStatus()).toHaveTextContent("Comment 1 of 3 is marked on page 2."));
          expect(screen.queryByRole("button", { name: "Show the whole comment" })).not.toBeInTheDocument();

          const shown = screen.getByText("A long comment on volunteers").parentElement!.parentElement!;
          runLong(shown);

          const more = screen.getByRole("button", { name: "Show the whole comment" });
          expect(more).toHaveAttribute("aria-expanded", "false");
          expect(more.getAttribute("aria-controls")).toContain(shown.id);
          await userEvent.click(more);
          expect(screen.getByRole("button", { name: "Show less of the comment" }))
            .toHaveAttribute("aria-expanded", "true");
          expect(shown).not.toHaveStyle({ overflowY: "hidden" });
        });

        it("starts it from its top again once folded, wherever it was scrolled while cut", async () => {
          showMarks({ renderMarkDetails: renderComment });
          await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
          const shown = screen.getByText("A long comment on volunteers").parentElement!.parentElement!;
          runLong(shown);
          // As the browser scrolls it to show the focus.
          shown.scrollTop = 40;

          await userEvent.click(screen.getByRole("button", { name: "Show the whole passage" }));
          await userEvent.click(screen.getByRole("button", { name: "Show less of the passage" }));

          expect(shown.scrollTop).toBe(0);
        });

        it("shows all of it once the focus moves into what is cut", async () => {
          showMarks({ renderMarkDetails: renderComment });
          await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
          runLong(screen.getByText("A long comment on volunteers").parentElement!.parentElement!);

          act(() => screen.getByRole("button", { name: "Reply on volunteers" }).focus());

          expect(screen.getByRole("button", { name: "Show less of the passage" }))
            .toHaveAttribute("aria-expanded", "true");
        });

        it("keeps the card to part of the viewer's height, scrolling it, so all it holds stays in reach", async () => {
          showMarks({ renderMarkDetails: renderComment });
          await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

          expect(screen.getByRole("group", { name: "Passage" })).toHaveStyle({ maxHeight: "60%", overflowY: "auto" });
        });

        describe("with a field to type in under the passage", () => {
          // A passage running past its lines, so the card has a button saying whether it is open.
          beforeEach(() => {
            vi.spyOn(HTMLSpanElement.prototype, "getClientRects").mockReturnValue({ length: 5 } as DOMRectList);
          });

          // A comment, written in a box opened by Reply and closed by Save.
          function Comment({ writing: startWriting }: { writing: boolean }) {
            const [ writing, setWriting ] = useState(startWriting);
            return writing
              ? (
                <>
                  <textarea aria-label="Comment" />
                  <button type="button" onClick={() => setWriting(false)}>Save</button>
                </>
              )
              : <button type="button" onClick={() => setWriting(true)}>Reply</button>;
          }

          it("is open while the comment is written, all of it in reach, and closed once it is saved", async () => {
            showMarks({ renderMarkDetails: () => <Comment writing /> });
            await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

            expect(screen.queryByRole("button", { name: /^Show (the whole|less of the) passage$/ }))
              .not.toBeInTheDocument();
            expect(screen.getByRole("textbox", { name: "Comment" }).parentElement)
              .not.toHaveStyle({ overflowY: "hidden" });

            await userEvent.click(screen.getByRole("button", { name: "Save" }));

            expect(screen.getByRole("button", { name: "Show the whole passage" }))
              .toHaveAttribute("aria-expanded", "false");
          });

          it("is left open after the comment is saved when the person had opened it", async () => {
            showMarks({ renderMarkDetails: () => <Comment writing={false} /> });
            await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));
            await userEvent.click(screen.getByRole("button", { name: "Show the whole passage" }));

            await userEvent.click(screen.getByRole("button", { name: "Reply" }));
            await userEvent.click(screen.getByRole("button", { name: "Save" }));

            expect(screen.getByRole("button", { name: "Show less of the passage" }))
              .toHaveAttribute("aria-expanded", "true");
          });

          it("is not opened by a checkbox, which has nothing to type in", async () => {
            showMarks({ renderMarkDetails: () => <input type="checkbox" aria-label="Resolved" /> });
            await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

            expect(screen.getByRole("button", { name: "Show the whole passage" }))
              .toHaveAttribute("aria-expanded", "false");
          });
        });
      });

      it("lets what it shows be typed in without taking the reader anywhere", async () => {
        stubLayout({ elementWidth: 1000 });
        const onSelectMark = showMarks({ renderMarkDetails, selectedMarkId: "volunteers" });
        await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
        getFrame().scrollTop = 0;

        await userEvent.type(screen.getByRole("textbox", { name: "About schedule" }), "Why?");

        expect(screen.getByRole("textbox", { name: "About schedule" })).toHaveValue("Why?");
        expect(onSelectMark).not.toHaveBeenCalled();
        expect(getFrame().scrollTop).toBe(0);
      });
    });

    describe("as the passages and the selection change", () => {
      it("keeps the view of the document as the selection moves to passages on other pages", async () => {
        showMarks({ marks: MARKS.map(mark => ({ ...mark, page: mark.id === "schedule" ? 3 : 2 })) });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        await userEvent.click(screen.getByRole("button", { name: "Next passage" }));

        expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
        expect(fakePdf.viewers).toHaveLength(1);
      });

      it("keeps to the first passage given while it is looked for, even when a later one is found first", async () => {
        fakePdf.pages = [ TEXTS[2], "Contents.", QUOTE ];
        showMarks({ marks: [ MARKS[1], MARKS[2] ] });

        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 2 is marked on page 3."));
        expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
        expect(getFrame().scrollTop).toBe(MATCH_TOP);
      });

      it("does not look for the passages again when given equal ones", async () => {
        const onClose = vi.fn();
        const { rerender } = render(withTheme(<PdfViewer url={URL} marks={[ ...MARKS ]} onClose={onClose} />));
        await waitFor(() => expect(getDrawnMarks(getFrame())[2]).toHaveLength(1));

        rerender(withTheme(<PdfViewer url={URL} marks={MARKS.map(mark => ({ ...mark }))} onClose={onClose} />));

        expect(fakePdf.textReads).toEqual([ 1, 2, 3 ]);
        expect(getDrawnMarks(getFrame())[2]).toHaveLength(1);
      });

      // A caller that holds the selection and selects what the viewer reports.
      function Held({ initial, onReport }: { initial: string; onReport: (id: string) => void }) {
        const [selected, setSelected] = useState(initial);
        const report = (id: string) => {
          onReport(id);
          setSelected(id);
        };
        return <PdfViewer url={URL} marks={MARKS} selectedMarkId={selected} onSelectMark={report} onClose={vi.fn()} />;
      }

      it("takes the reader to a passage the caller selects", async () => {
        const viewer = (selected: string) => (
          withTheme(<PdfViewer url={URL} marks={MARKS} selectedMarkId={selected} onClose={vi.fn()} />)
        );
        const { rerender } = render(viewer("volunteers"));
        await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
        getFrame().scrollTop = 0;

        rerender(viewer("schedule"));

        expect(getStatus()).toHaveTextContent("Passage 2 of 3 is marked on page 3.");
        expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
        expect(getFrame().scrollTop).toBe(MATCH_TOP);
      });

      it("leaves the reader where they are when the caller selects the mark they clicked", async () => {
        const onReport = vi.fn();
        render(withTheme(<Held initial="schedule" onReport={onReport} />));
        await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
        getFrame().scrollTop = 0;

        // The click falls on the mark drawn first, the one on page 2.
        await userEvent.pointer({ keys: "[MouseLeft]", target: getFrame(), coords: AT_MARK });

        expect(onReport).toHaveBeenCalledWith("volunteers");
        expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2.");
        expect(getFrame().scrollTop).toBe(0);
      });

      it("takes the reader back to a mark they clicked once the caller selects it again", async () => {
        // A caller that echoes what the viewer reports, and has buttons of its own to select with.
        function Choosing() {
          const [selected, setSelected] = useState("schedule");
          return (
            <>
              <button type="button" onClick={() => setSelected("schedule")}>Choose the schedule</button>
              <button type="button" onClick={() => setSelected("volunteers")}>Choose the volunteers</button>
              <PdfViewer
                url={URL}
                marks={MARKS}
                selectedMarkId={selected}
                onSelectMark={setSelected}
                onClose={vi.fn()}
              />
            </>
          );
        }
        render(withTheme(<Choosing />));
        await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
        await userEvent.pointer({ keys: "[MouseLeft]", target: getFrame(), coords: AT_MARK });
        // The caller's buttons are behind the viewer's dialog, which hides them from screen readers.
        fireEvent.click(screen.getByRole("button", { name: "Choose the schedule", hidden: true }));
        expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Choose the volunteers", hidden: true }));

        expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2.");
        expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
      });

      it("shows another selection on the marks drawn, without drawing them again", async () => {
        const viewer = (selected: string) => (
          withTheme(<PdfViewer url={URL} marks={MARKS} selectedMarkId={selected} onClose={vi.fn()} />)
        );
        const { rerender } = render(viewer("volunteers"));
        await waitFor(() => expect(getDrawnMarks(getFrame())[3]).toHaveLength(1));
        const drawn = Array.from(getFrame().querySelectorAll("[data-mark-id]"));

        rerender(viewer("schedule"));

        // The very elements drawn before, not new ones that look the same.
        expect(drawn.every(mark => mark.isConnected)).toBe(true);
        expect(getFrame().querySelector("[data-mark-id='schedule']")).toHaveClass("selected");
        expect(getFrame().querySelector("[data-mark-id='volunteers']")).not.toHaveClass("selected");
      });

      it("keeps the passages already found marked when another is added", async () => {
        const viewer = (marks: Mark[]) => withTheme(<PdfViewer url={URL} marks={marks} onClose={vi.fn()} />);
        const { rerender } = render(viewer(MARKS));
        await waitFor(() => expect(getDrawnMarks(getFrame())[3]).toHaveLength(1));
        const added: Mark = { id: "added", quote: TEXTS[1], kind: "annotation" };

        rerender(viewer([ ...MARKS, added ]));

        expect(getDrawnMarks(getFrame())[3]).toHaveLength(1);
        await waitFor(() => expect(getDrawnMarks(getFrame())[2]).toHaveLength(2));
      });
    });

    describe("in the document", () => {
      it("selects a mark clicked, without moving the reader", async () => {
        // The first mark given is selected, on page 3. The click falls on the mark drawn first, on page 2.
        const onSelectMark = showMarks({ marks: [ MARKS[2], MARKS[1] ] });
        await waitFor(() => expect(getFrame().scrollTop).toBe(MATCH_TOP));
        getFrame().scrollTop = 0;

        await clickMark();

        expect(onSelectMark).toHaveBeenCalledWith("volunteers");
        expect(getStatus()).toHaveTextContent("Passage 2 of 2 is marked on page 2.");
        expect(getFrame().scrollTop).toBe(0);
      });

      it("takes neither a drag nor the end of selecting text for a click on a mark", async () => {
        const onSelectMark = showMarks({ marks: [ MARKS[2], MARKS[1] ] });
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 2 is marked on page 3."));

        await userEvent.pointer([
          { keys: "[MouseLeft>]", target: getFrame(), coords: { clientX: 0, clientY: MATCH_TOP + 10 } },
          { coords: { clientX: 50, clientY: MATCH_TOP + 10 } },
          { keys: "[/MouseLeft]" },
        ]);
        vi.spyOn(window, "getSelection").mockReturnValue({ isCollapsed: false } as Selection);
        await clickMark();

        expect(onSelectMark).not.toHaveBeenCalled();
      });

      it("shows a pointer over a mark", async () => {
        showMarks();
        await waitFor(() => expect(getStatus()).toHaveTextContent("Passage 1 of 3 is marked on page 2."));

        await userEvent.pointer({ target: getFrame(), coords: AT_MARK });
        expect(getFrame()).toHaveClass(OVER_MARK_CLASS);

        await userEvent.pointer({ target: getFrame(), coords: { clientX: 50, clientY: 10 } });
        expect(getFrame()).not.toHaveClass(OVER_MARK_CLASS);
      });
    });
  });

  describe("while passages are looked for", () => {
    it("shows how much of the document has been read along its top, until every passage is placed", async () => {
      fakePdf.holdText = true;
      show({ quote: "A sentence that is nowhere in the document." });

      const bar = await screen.findByRole("progressbar", { name: "Looking for the passage" });
      expect(bar).toHaveAttribute("aria-valuenow", "0");

      act(() => fakePdf.releaseText?.());

      await waitFor(() => expect(getStatus()).toHaveTextContent("The passage is not in this document."));
      expect(screen.queryByRole("progressbar", { name: "Looking for the passage" })).not.toBeInTheDocument();
    });

    it("names the passages looked for together when there are several", async () => {
      fakePdf.holdText = true;
      const marks: Mark[] = [ "A sentence that is nowhere in the document.", QUOTE ]
        .map((quote, index) => ({ id: `passage-${index}`, quote, kind: "assistant" }));
      render(withTheme(<PdfViewer url={URL} marks={marks} onClose={vi.fn()} />));

      expect(await screen.findByRole("progressbar", { name: "Looking for the passages" })).toBeInTheDocument();
    });

    it("names what it looks for as the caller calls the marks", async () => {
      fakePdf.holdText = true;
      const marks: Mark[] = [ "A sentence that is nowhere in the document.", QUOTE ]
        .map((quote, index) => ({ id: `comment-${index}`, quote, kind: "annotation" }));
      const comments = { one: "comment", many: "comments" };
      render(withTheme(<PdfViewer url={URL} marks={marks} markName={comments} onClose={vi.fn()} />));

      expect(await screen.findByRole("progressbar", { name: "Looking for the comments" })).toBeInTheDocument();
    });

    it("shows nothing for a document with no passages to look for", async () => {
      render(withTheme(<PdfViewer url={URL} marks={[]} onClose={vi.fn()} />));

      expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
      expect(screen.queryByRole("progressbar", { name: "Looking for the passages" })).not.toBeInTheDocument();
      expect(fakePdf.textReads).toEqual([]);
    });
  });

  describe("with passages placed by their spans", () => {
    // The memo's second page, two lines that run on in its text without a space.
    const LINES = "Volunteers who, on a casual basis,\nassist from time to time.";
    const AFTER_BREAK = LINES.indexOf("\n");

    beforeEach(() => {
      fakePdf.pages = [ "The memo, its cover and title.", LINES, "The schedule continues for one year." ];
    });

    // One mark, placed by the spans given.
    const placedOn = (...spans: MarkSpan[]): Mark[] => [ { id: "placed", spans, kind: "annotation" } ];

    it("stops taking the reader to a passage found where nothing can be drawn once its page is drawn", async () => {
      fakePdf.pages = [ "The memo, its cover and title.", "", "The schedule continues for one year." ];
      fakePdf.drawShownPageOnly = true;
      render(withTheme(<PdfViewer url={URL} marks={placedOn({ page: 2, start: 0, end: 0 })} onClose={vi.fn()} />));
      expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
      await waitFor(() => expect(getViewer().getPageView(1)?.textLayer).not.toBeNull());

      // As PDF.js moves to the page the reader scrolls to, and draws it.
      act(() => {
        getViewer().currentPageNumber = 3;
      });

      await waitFor(() => expect(getViewer().getPageView(2)?.textLayer).not.toBeNull());
      expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    });

    it("marks the passage where its spans say, showing the text found there", async () => {
      const marks = placedOn({ page: 2, start: 16, end: AFTER_BREAK + 6 });
      render(withTheme(<PdfViewer url={URL} marks={marks} onClose={vi.fn()} />));

      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      expect(getPassage("“on a casual basis, assist”")).toBeInTheDocument();
      expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
      expect(getDrawnMarks(getFrame())).toEqual({ 2: [ "iap-mark iap-mark-annotation selected" ] });
      expect(getFrame().scrollTop).toBe(MATCH_TOP);
    });

    it("reads only the pages its spans are on", async () => {
      render(withTheme(<PdfViewer url={URL} marks={placedOn({ page: 3, start: 0, end: 12 })} onClose={vi.fn()} />));

      await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
      expect(fakePdf.textReads).toEqual([ 3 ]);
    });

    it("lists it beside passages found by their quote, naming every page it runs over", async () => {
      stubLayout({ elementWidth: 1000 });
      const marks: Mark[] = [
        { id: "quoted", quote: "The schedule continues for one year.", kind: "assistant" },
        ...placedOn({ page: 1, start: 4, end: 8 }, { page: 2, start: 0, end: 10 }, { page: 3, start: 0, end: 12 }),
      ];
      render(withTheme(<PdfViewer url={URL} marks={marks} onClose={vi.fn()} />));

      expect(await screen.findByRole("button", { name: "Show passage 2 on pages 1 to 3" })).toBeInTheDocument();
      const passages = within(screen.getByRole("list", { name: "Passages" })).getAllByRole("listitem");
      expect(passages.map(passage => passage.textContent)).toEqual([
        "“The schedule continues for one year.”found on page 3",
        "“memo Volunteers The schedule”pages 1–3",
      ]);
    });

    it("says it is not in the document when its spans do not fit it", async () => {
      render(withTheme(<PdfViewer url={URL} marks={placedOn({ page: 2, start: 0, end: 999 })} onClose={vi.fn()} />));

      await waitFor(() => expect(getStatus()).toHaveTextContent("The passage is not in this document."));
      expect(getDrawnMarks(getFrame())).toEqual({});
    });
  });

  describe("commenting on text selected", () => {
    const LINES = "The memo covers new volunteers.\nVolunteers who, on a casual basis, assist from time to time.";

    beforeEach(() => {
      fakePdf.pages = [ "Cover page of the document.", LINES, "The schedule continues for one year." ];
    });

    // Shows the viewer with no marks, and gives back its onAnnotate and onClose mocks.
    function showAnnotating(props: Partial<PdfViewerProps> = {}) {
      const onAnnotate = vi.fn();
      const onClose = vi.fn();
      render(withTheme(<PdfViewer url={URL} marks={[]} onAnnotate={onAnnotate} onClose={onClose} {...props} />));
      return { onAnnotate, onClose };
    }

    // Selects part of a line on a page drawn, as a person would.
    function selectText(page: number, line: number, from: number, to: number) {
      const text = getFrame().querySelectorAll(`[data-page-number="${page}"] .textLayer span`)[line].firstChild as Text;
      const range = document.createRange();
      range.setStart(text, from);
      range.setEnd(text, to);
      const selection = document.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    }

    // Waits until every page is drawn, then for the viewer to start following the selection, which it does
    // once the document is shown.
    async function waitForPages() {
      await waitFor(() => expect(getFrame().querySelectorAll(".textLayer")).toHaveLength(3));
      await act(() => Promise.resolve());
    }

    it("offers to comment on text selected once the selection settles", async () => {
      showAnnotating();
      await waitForPages();

      selectText(2, 1, 16, 33);

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
      expect(await screen.findByRole("button", { name: "Comment" })).toBeInTheDocument();
    });

    it("gives the passage selected as an anchor, and lets go of the selection", async () => {
      const { onAnnotate } = showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);

      await userEvent.click(await screen.findByRole("button", { name: "Comment" }));

      const lineStart = "The memo covers new volunteers.".length;
      await waitFor(() => expect(onAnnotate).toHaveBeenCalledWith({
        start: { page: 2, char: lineStart + 16 },
        end: { page: 2, char: lineStart + 33 },
        quote: "on a casual basis",
        before: "new volunteers. Volunteers who,",
        after: ", assist from time to time.",
      }));
      expect(document.getSelection()?.isCollapsed).toBe(true);
      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
    });

    it("offers it further under the selection when it was made by touch, past the phone's handles", async () => {
      showAnnotating();
      await waitForPages();
      getFrame().getBoundingClientRect = () => new DOMRect(0, 0, 600, 800);
      selectText(2, 1, 16, 33);
      const byMouse = Number.parseFloat((await screen.findByRole("button", { name: "Comment" })).style.top);

      await userEvent.pointer({ keys: "[TouchA]", target: getFrame() });
      selectText(2, 1, 16, 33);
      await waitFor(() => expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument());

      const byTouch = Number.parseFloat((await screen.findByRole("button", { name: "Comment" })).style.top);
      expect(byTouch).toBeGreaterThan(byMouse);
    });

    it("waits for the pointer to be let go of when selecting with it", async () => {
      showAnnotating();
      await waitForPages();

      // With fireEvent, since user-event would move the selection itself.
      fireEvent.pointerDown(getFrame());
      selectText(2, 1, 16, 33);
      await act(() => new Promise(resolve => setTimeout(resolve, 2 * SETTLE_TIME)));

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();

      fireEvent.pointerUp(getFrame());
      expect(await screen.findByRole("button", { name: "Comment" })).toBeInTheDocument();
    });

    it("makes no offer once the selection is let go of", async () => {
      showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);
      act(() => {
        document.getSelection()?.removeAllRanges();
      });
      await act(() => new Promise(resolve => setTimeout(resolve, 2 * SETTLE_TIME)));

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
    });

    it("puts the offer away while the document scrolls, and makes it again once it stops", async () => {
      showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);
      await screen.findByRole("button", { name: "Comment" });

      act(() => {
        getFrame().dispatchEvent(new Event("scroll"));
      });

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
      expect(await screen.findByRole("button", { name: "Comment" })).toBeInTheDocument();
    });

    it("puts the offer away while the document zooms, and makes it again if the selection outlasts it", async () => {
      showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);
      await screen.findByRole("button", { name: "Comment" });

      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
      expect(await screen.findByRole("button", { name: "Comment" })).toBeInTheDocument();
    });

    it("keeps what was selected once the button is pressed, even if pressing clears the selection", async () => {
      const { onAnnotate } = showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);
      const button = await screen.findByRole("button", { name: "Comment" });

      fireEvent.pointerDown(button);
      act(() => {
        document.getSelection()?.removeAllRanges();
      });
      await act(() => new Promise(resolve => setTimeout(resolve, 2 * SETTLE_TIME)));
      fireEvent.click(button);

      await waitFor(() => expect(onAnnotate).toHaveBeenCalledWith(expect.objectContaining({ quote: "on a casual basis" })));
    });

    it("lets go of what it held once the pointer is pressed anywhere else", async () => {
      const { onAnnotate } = showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);
      fireEvent.pointerDown(await screen.findByRole("button", { name: "Comment" }));

      fireEvent.pointerDown(document.body);
      selectText(2, 1, 0, 10);
      await waitFor(() => expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument());
      fireEvent.click(await screen.findByRole("button", { name: "Comment" }));

      await waitFor(() => expect(onAnnotate).toHaveBeenCalledWith(expect.objectContaining({ quote: "Volunteers" })));
    });

    it("puts the offer away on Escape, without closing the viewer, until the selection changes", async () => {
      const { onClose } = showAnnotating();
      await waitForPages();
      selectText(2, 1, 16, 33);
      await screen.findByRole("button", { name: "Comment" });

      fireEvent.keyDown(getFrame(), { key: "Escape" });

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      selectText(2, 1, 0, 10);
      expect(await screen.findByRole("button", { name: "Comment" })).toBeInTheDocument();
      fireEvent.keyDown(getFrame(), { key: "Escape" });
      fireEvent.keyDown(getFrame(), { key: "Escape" });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("offers nothing for text selected outside the document, or for spaces alone", async () => {
      showAnnotating({ title: "The protocol" });
      await waitForPages();

      const title = screen.getByRole("heading", { name: "The protocol" }).firstChild as Text;
      act(() => {
        document.getSelection()?.selectAllChildren(title.parentElement!);
      });
      selectText(2, 1, 15, 16);
      await act(() => new Promise(resolve => setTimeout(resolve, 2 * SETTLE_TIME)));

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
    });

    it("offers nothing without a caller to tell", async () => {
      render(withTheme(<PdfViewer url={URL} marks={[]} onClose={vi.fn()} />));
      await waitForPages();

      selectText(2, 1, 16, 33);
      await act(() => new Promise(resolve => setTimeout(resolve, 2 * SETTLE_TIME)));

      expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
    });
  });

  describe("searching the document", () => {
    // "the" is on the first page and the third. A search from the passage's page, the second, finds the match
    // on the third first.
    const QUERY = "the";

    function getSearchField() {
      return screen.getByRole("textbox", { name: "Search the document" });
    }

    describe("in a narrow viewer", () => {
      // Shows the viewer, and opens its search once the passage is found.
      async function openSearch() {
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.click(screen.getByRole("button", { name: "Search the document" }));
      }

      it("takes the toolbar's place, finds every match and steps through them, round to the first", async () => {
        await openSearch();
        expect(getSearchField()).toHaveFocus();
        expect(screen.queryByRole("button", { name: "Zoom in" })).not.toBeInTheDocument();

        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));
        expect(screen.getByText("2 of 2")).toBeInTheDocument();
        expect(getViewer().currentPageNumber).toBe(3);

        await userEvent.click(screen.getByRole("button", { name: "Next match" }));
        expect(getStatus()).toHaveTextContent("Match 1 of 2.");
        expect(getViewer().currentPageNumber).toBe(1);

        await userEvent.click(screen.getByRole("button", { name: "Previous match" }));
        expect(getStatus()).toHaveTextContent("Match 2 of 2.");
      });

      it("steps with Enter and Shift+Enter, and closes on Escape, giving the focus back", async () => {
        const { onClose } = show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.click(screen.getByRole("button", { name: "Search the document" }));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));

        await userEvent.keyboard("{Enter}");
        expect(getStatus()).toHaveTextContent("Match 1 of 2.");
        await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
        expect(getStatus()).toHaveTextContent("Match 2 of 2.");

        await userEvent.keyboard("{Escape}");

        expect(screen.queryByRole("textbox", { name: "Search the document" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Search the document" })).toHaveFocus();
        expect(getStatus()).toHaveTextContent(FOUND);
        expect(fakePdf.finds.at(-1)).toMatchObject({ query: "" });
        expect(onClose).not.toHaveBeenCalled();
      });

      it("closes on Escape from its other controls too, rather than closing the viewer", async () => {
        const { onClose } = show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.click(screen.getByRole("button", { name: "Search the document" }));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));

        screen.getByRole("button", { name: "Next match" }).focus();
        await userEvent.keyboard("{Escape}");

        expect(screen.queryByRole("textbox", { name: "Search the document" })).not.toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
      });

      it("closes from its own button", async () => {
        await openSearch();

        await userEvent.click(screen.getByRole("button", { name: "Close the search" }));

        expect(screen.getByRole("button", { name: "Zoom in" })).toBeInTheDocument();
      });

      it("says when nothing matches", async () => {
        await openSearch();

        await userEvent.type(getSearchField(), "elephant");

        await waitFor(() => expect(getStatus()).toHaveTextContent("No matches in this document."));
        expect(screen.getByText("No matches")).toBeInTheDocument();
      });

      it("reads only as far as the first page with text to tell that the document has text", async () => {
        fakePdf.pages = [ "Cover.", "Contents.", "Foreword.", "Index." ];
        show({ quote: "Yes" });
        await screen.findByText("Page 1 of 4");
        await userEvent.click(screen.getByRole("button", { name: "Search the document" }));

        await userEvent.type(getSearchField(), "elephant");

        await waitFor(() => expect(getStatus()).toHaveTextContent("No matches in this document."));
        expect(fakePdf.textReads).toEqual([ 1 ]);
      });

      it("says when the document has no text to search", async () => {
        fakePdf.pages = [ "", " " ];
        show({ quote: "Yes" });
        await screen.findByText("Page 1 of 2");
        await userEvent.click(screen.getByRole("button", { name: "Search the document" }));

        await userEvent.type(getSearchField(), QUERY);

        await waitFor(() => expect(getStatus()).toHaveTextContent("This document has no text to search."));
        expect(screen.getByText("No text to search")).toBeInTheDocument();
      });

      it("opens on Ctrl+F while the focus is in the viewer", async () => {
        show();
        await screen.findByText("Page 2 of 3");
        getFrame().focus();

        await userEvent.keyboard("{Control>}f{/Control}");

        expect(getSearchField()).toHaveFocus();
      });

      it("offers no search before the document opens", () => {
        vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
        show();

        expect(screen.getByRole("button", { name: "Search the document" })).toBeDisabled();
      });

      it("searches again in the dialog it pops out into", async () => {
        const place = createPlace();
        show({ container: place });
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.click(screen.getByRole("button", { name: "Search the document" }));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));
        fakePdf.finds = [];

        await userEvent.click(screen.getByRole("button", { name: "Pop out" }));

        await waitFor(() => expect(fakePdf.finds).toEqual([ { type: "", query: QUERY, findPrevious: false } ]));
        expect(getStatus()).toHaveTextContent(/^Match \d of 2\.$/);
        expect(getSearchField()).toHaveValue(QUERY);

        await userEvent.click(screen.getByRole("button", { name: "Close the search" }));
        expect(screen.getByRole("button", { name: "Search the document" })).toHaveFocus();
      });
    });

    describe("in a wide viewer", () => {
      beforeEach(() => {
        stubLayout({ elementWidth: 1000 });
      });

      it("keeps the search in the toolbar, where Escape clears it, and a second Escape closes the viewer", async () => {
        const { onClose } = show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        expect(screen.getByRole("button", { name: "Zoom in" })).toBeInTheDocument();

        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));

        await userEvent.keyboard("{Escape}");
        expect(getSearchField()).toHaveValue("");
        expect(getStatus()).toHaveTextContent(FOUND);
        expect(onClose).not.toHaveBeenCalled();

        await userEvent.keyboard("{Escape}");
        expect(onClose).toHaveBeenCalled();
      });

      it("shows the matches as PDF.js counts them, with a spinner until it has searched every page", async () => {
        fakePdf.pagesSearched = 0;
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));

        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));
        await act(() => new Promise(resolve => setTimeout(resolve, 600)));
        expect(screen.getByRole("progressbar", { name: "Searching the pages" })).toBeInTheDocument();

        fakePdf.pagesSearched = 2;
        // A count without a current match changes nothing.
        act(() => getViewer().eventBus.dispatch("updatefindmatchescount", { matchesCount: { current: 0, total: 3 } }));
        act(() => getViewer().eventBus.dispatch("updatefindmatchescount", { matchesCount: { current: 2, total: 5 } }));
        expect(await screen.findByText("2 of 5")).toBeInTheDocument();
        expect(screen.getByRole("progressbar", { name: "Searching the pages" })).toBeInTheDocument();

        fakePdf.pagesSearched = undefined;
        await waitFor(() => expect(screen.queryByRole("progressbar", { name: "Searching the pages" })).not.toBeInTheDocument());
      });

      it("keeps the match stepped to while PDF.js is still counting", async () => {
        fakePdf.pagesSearched = 0;
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);
        act(() => getViewer().eventBus.dispatch("updatefindmatchescount", { matchesCount: { current: 1, total: 5 } }));
        expect(await screen.findByText("1 of 5")).toBeInTheDocument();

        // As PDF.js reports a step to the next match
        act(() => getViewer().eventBus.dispatch("updatefindcontrolstate", {
          state: FindState.FOUND,
          matchesCount: { current: 2, total: 5 },
        }));
        await act(() => new Promise(resolve => setTimeout(resolve, 600)));

        expect(screen.getByText("2 of 5")).toBeInTheDocument();
      });

      it("follows the count again after a step, as PDF.js counts afresh from the page in view", async () => {
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(screen.queryByRole("progressbar", { name: "Searching the pages" })).not.toBeInTheDocument());

        fakePdf.pagesSearched = 1;
        await userEvent.keyboard("{Enter}");
        act(() => getViewer().eventBus.dispatch("updatefindmatchescount", { matchesCount: { current: 6, total: 9 } }));

        expect(await screen.findByText("6 of 9")).toBeInTheDocument();
      });

      it("shows a spinner while the pages are searched, before any match is found", async () => {
        fakePdf.holdSearch = true;
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));

        await userEvent.type(getSearchField(), QUERY);

        expect(await screen.findByRole("progressbar", { name: "Searching the pages" })).toBeInTheDocument();
        expect(screen.queryByText(/^\d+ of \d+$/)).not.toBeInTheDocument();
      });

      it("shows and announces a match found before it was counted only once its count is known", async () => {
        fakePdf.holdSearch = true;
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);

        act(() => getViewer().eventBus.dispatch("updatefindcontrolstate", {
          state: 0,
          matchesCount: { current: 0, total: 0 },
        }));
        expect(screen.queryByText("0 of 0")).not.toBeInTheDocument();
        expect(getStatus()).not.toHaveTextContent("Match");

        act(() => getViewer().eventBus.dispatch("updatefindmatchescount", { matchesCount: { current: 1, total: 4 } }));

        expect(await screen.findByText("1 of 4")).toBeInTheDocument();
        expect(getStatus()).toHaveTextContent("Match 1 of 4.");
      });

      it("takes the count PDF.js has given already for a match it says is found without one", async () => {
        fakePdf.holdSearch = true;
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);

        act(() => getViewer().eventBus.dispatch("updatefindmatchescount", { matchesCount: { current: 2, total: 7 } }));
        act(() => getViewer().eventBus.dispatch("updatefindcontrolstate", {
          state: 0,
          matchesCount: { current: 0, total: 0 },
        }));

        expect(screen.getByText("2 of 7")).toBeInTheDocument();
        expect(getStatus()).toHaveTextContent("Match 2 of 7.");
      });

      it("counts a new search's matches once PDF.js has begun it, not the last search's it still holds", async () => {
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));
        await waitFor(() => expect(screen.queryByRole("progressbar", { name: "Searching the pages" })).not.toBeInTheDocument());

        fakePdf.holdSearch = true;
        await userEvent.tripleClick(getSearchField());
        await userEvent.keyboard("year");
        await act(() => new Promise(resolve => setTimeout(resolve, 600)));
        expect(screen.getByRole("progressbar", { name: "Searching the pages" })).toBeInTheDocument();

        act(() => fakePdf.releaseSearch?.());

        expect(await screen.findByText("1 of 1")).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("progressbar", { name: "Searching the pages" })).not.toBeInTheDocument());
      });

      it("leaves the reader where they are when zooming, rather than taking them back to the match", async () => {
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));
        getFrame().scrollTop = 100;

        await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));

        expect(getFrame().scrollTop).toBe(100);
      });

      it("keeps the match buttons in place, disabled until there are matches to go between", async () => {
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        const buttons = () => [ "Previous match", "Next match" ].map(name => screen.getByRole("button", { name }));
        buttons().forEach(button => expect(button).toBeDisabled());

        // Only the cover's own page has "cover".
        await userEvent.type(getSearchField(), "cover");
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 1 of 1."));
        buttons().forEach(button => expect(button).toBeDisabled());

        // From the cover's page, where that search left the reader.
        await userEvent.clear(getSearchField());
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 1 of 2."));
        buttons().forEach(button => expect(button).toBeEnabled());
      });

      it("focuses the search on Ctrl+F, selecting what it holds so typing replaces it", async () => {
        show();
        await screen.findByText("Page 2 of 3");
        await userEvent.type(getSearchField(), QUERY);
        getFrame().focus();

        await userEvent.keyboard("{Meta>}f{/Meta}");

        const field = getSearchField() as HTMLInputElement;
        expect(field).toHaveFocus();
        expect([ field.selectionStart, field.selectionEnd ]).toEqual([ 0, QUERY.length ]);
      });

      it("scrolls the match into view in the frame", async () => {
        show();
        await waitFor(() => expect(getStatus()).toHaveTextContent(FOUND));
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 2 of 2."));
        getFrame().scrollTop = 0;

        await userEvent.keyboard("{Enter}");

        expect(getStatus()).toHaveTextContent("Match 1 of 2.");
        expect(getFrame().scrollTop).toBe(MATCH_TOP);
      });

      it("stops taking the reader to the passage once they search", async () => {
        fakePdf.holdText = true;
        show();
        await screen.findByText("Page 1 of 3");
        await userEvent.type(getSearchField(), QUERY);
        await waitFor(() => expect(getStatus()).toHaveTextContent("Match 1 of 2."));
        getFrame().scrollTop = 0;

        act(() => fakePdf.releaseText?.());

        await waitFor(() => expect(getDrawnMarks(getFrame())).toEqual({ 2: [ ASSISTANT_MARK ] }));
        expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
        expect(getFrame().scrollTop).toBe(0);
      });
    });
  });
});
