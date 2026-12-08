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

import { act } from "@testing-library/react";

import { stubFetch } from "@iap/frontend-commons/fetch.fixture";

// A stand-in for pdfjs-dist and its viewer, which follows the protocol the real ones follow with each
// other and with PdfViewer. The document gives each page's text, and events go on the bus. The link
// service moves the viewer, and the viewer draws each page's text layer as it is shown. Tests load it
// through vi.mock("pdfjs-dist", ...) and vi.mock("pdfjs-dist/web/pdf_viewer.mjs", ...), and steer it
// through fakePdf.

export const QUOTE = "Volunteers who, on a casual basis, assist from time to time.";

const DEFAULT_PAGES = [ "Cover page of the document.", QUOTE, "The schedule continues for one year." ];

// How far down its page every passage sits, so a test can tell whether it was scrolled into view.
export const MATCH_TOP = 500;

// The name PDF.js loads the page's one font under.
export const FONT_NAME = "g_d0_f1";

const PAGE_WIDTH = 600;
const PAGE_HEIGHT = 800;

// As wide as a page at a scale of 1, so a page fitted edge to edge keeps that scale
const FRAME_WIDTH = 600;

// The search states PDF.js's viewer exports.
export const FindState = { FOUND: 0, NOT_FOUND: 1, WRAPPED: 2, PENDING: 3 };

type Listener = (event: never) => void;

// The settings a test starts with, and empty records of what happened.
function createDefaults() {
  return {
    pages: [ ...DEFAULT_PAGES ],
    // The pages of each document, by the URL the viewer fetches it from. Any other URL opens fakePdf.pages.
    documents: {} as Record<string, string[]>,
    // What opening the document fails with, if anything.
    openFailure: undefined as Error | undefined,
    // Package folders the build did not publish, as asset names.
    unpublished: [] as string[],
    // Set to hold back reading the pages' text, or the text of the pages from one on, until releaseText()
    // is called.
    holdText: false,
    holdTextFrom: undefined as number | undefined,
    releaseText: undefined as (() => void) | undefined,
    // Set to hold back the first page being shown until releasePages() is called.
    holdPages: false,
    releasePages: undefined as (() => void) | undefined,
    // Pages whose text PDF.js fails to read, by number.
    unreadable: [] as number[],
    // Set to draw only the page shown, as PDF.js does with a long document, rather than every page.
    drawShownPageOnly: false,
    // Set to hold back drawing the pages shown until releaseDrawing() is called.
    holdDrawing: false,
    heldDrawing: [] as (() => void)[],
    // How many documents were opened, the options and the worker each open was given, and every page
    // whose text was read.
    opened: 0,
    openOptions: [] as object[],
    workers: [] as unknown[],
    textReads: [] as number[],
    // How many pages PDF.js's search has gone through for the last query, or every page when undefined.
    pagesSearched: undefined as number | undefined,
    // Set to hold a new search pending until releaseSearch() is called. The last search's matches stay
    // until then.
    holdSearch: false,
    releaseSearch: undefined as (() => void) | undefined,
    // Every search asked of PDF.js, as its find events.
    finds: [] as { type: string; query: string; findPrevious: boolean }[],
    // Every place the reader was put back at, as PDF.js's open parameters.
    hashes: [] as string[],
    viewers: [] as FakePDFViewer[],
    // Every zoom the viewer was set to, in order.
    scales: [] as (string | number)[],
    // How wide, in pixels, the frame showing a document is laid out inside, which jsdom leaves at 0.
    frameWidth: FRAME_WIDTH,
    // How many document loading tasks were destroyed.
    destroyedTasks: 0,
  };
}

// The stand-in's settings and records, which a test sets and reads, and resets after itself.
export const fakePdf = {
  ...createDefaults(),
  // Draws what was held back, and from then on draws each page as it comes.
  releaseDrawing(): void {
    fakePdf.holdDrawing = false;
    fakePdf.heldDrawing.splice(0).forEach(draw => draw());
  },
  // Puts back the defaults, and the layout stubLayout replaced on Range.
  reset(): void {
    Object.assign(fakePdf, createDefaults());
    delete (Range.prototype as Partial<Range>).getClientRects;
  },
};

// Stands in for the ResizeObserver, which jsdom never calls. The function returned gives frames a new width,
// outer and inner alike. It then tells every observer and waits for the next animation frame. Undo it with
// vi.unstubAllGlobals().
export function stubResizes(): (frames: HTMLElement[], width: number) => Promise<void> {
  const observers: ResizeObserverCallback[] = [];
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) {
      observers.push(callback);
    }

    observe(): void {
      // The function returned calls every callback instead.
    }

    disconnect(): void {
      // Nothing to disconnect.
    }
  });
  return async (frames, width) => {
    fakePdf.frameWidth = width;
    frames.forEach(frame => Object.defineProperty(frame, "offsetWidth", { value: width, configurable: true }));
    act(() => observers.forEach(observer => observer([], {} as ResizeObserver)));
    await act(() => new Promise(resolve => requestAnimationFrame(resolve)));
  };
}

// Lays out what jsdom does not. Every passage is one line MATCH_TOP down its page. A mark sits where its
// style puts it on its page, so scrolling to a mark scrolls by MATCH_TOP. Anything else is as wide and as
// high as given, which decides whether the viewer has room beside the document, and whether a mark is in
// view. Undo it with fakePdf.reset() for the passages and vi.restoreAllMocks() for the elements.
export function stubLayout({ elementWidth = 0, elementHeight = 0 } = {}): void {
  Range.prototype.getClientRects = () => [ new DOMRect(0, MATCH_TOP, 100, 20) ] as unknown as DOMRectList;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.dataset.markId === undefined) {
      return new DOMRect(0, 0, elementWidth, elementHeight);
    }
    const share = (value: string) => Number.parseFloat(value) / 100;
    const { left, top, width, height } = this.style;
    return new DOMRect(
      share(left) * PAGE_WIDTH,
      share(top) * PAGE_HEIGHT,
      share(width) * PAGE_WIDTH,
      share(height) * PAGE_HEIGHT,
    );
  });
}

// The class names of the marks drawn in the frame, by page number.
export function getDrawnMarks(frame: HTMLElement): Record<number, string[]> {
  const drawn: Record<number, string[]> = {};
  for (const mark of frame.querySelectorAll<HTMLElement>("[data-mark-id]")) {
    const page = Number(mark.closest<HTMLElement>("[data-page-number]")?.dataset.pageNumber);
    drawn[page] = [ ...drawn[page] ?? [], mark.className ];
  }
  return drawn;
}

// A failure as PDF.js reports it: an Error named after the kind of failure.
export function createPdfjsError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

// Where the build published a package folder, as assetManager answers, or an empty string for one it did
// not publish. Tests load it in place of assetManager's through vi.mock.
export function getAssetURL(url: string): Promise<string> {
  const name = url.replace(/^asset:/, "");
  if (fakePdf.unpublished.includes(name)) {
    return Promise.resolve("");
  }
  return Promise.resolve(`/libs/iap/resources/${name.replace(".", "/")}.0123456789abcdef.data/`);
}

// A browser worker, which jsdom does not have. After fail(), its script never ran, and PDF.js never
// hears back from it.
export class FakeWorker extends EventTarget {
  ran = true;

  constructor(readonly url: URL, readonly options: WorkerOptions) {
    super();
  }

  fail(): void {
    this.ran = false;
    this.dispatchEvent(new Event("error"));
  }
}

// What the server answers when the viewer fetches the file: its URL, which says which document it is
export function stubDocumentFetch(status = 200): void {
  stubFetch(({ url }) => new Response(new TextEncoder().encode(url), { status }));
}

// A document whose pages' text is as given, one text item per line, inside marked content.
class FakeDocument {
  readonly pages: string[];
  readonly numPages: number;
  #held: Promise<void> | undefined;

  constructor(pages: string[]) {
    this.pages = pages;
    this.numPages = pages.length;
  }

  getPage(pageNumber: number) {
    return Promise.resolve({
      getTextContent: async () => {
        await this.#hold(pageNumber);
        fakePdf.textReads.push(pageNumber);
        if (fakePdf.unreadable.includes(pageNumber)) {
          throw createPdfjsError("UnknownErrorException", "Bad text content");
        }
        const lines = (this.pages[pageNumber - 1] ?? "").split("\n");
        // Marked content, which says how the text is structured, holds none of it. Every line is in one font,
        // loaded under the name PDF.js gives it.
        const items = lines.map((str, index) => ({ str, hasEOL: index < lines.length - 1, fontName: FONT_NAME }));
        return { items: [ { type: "beginMarkedContent" }, ...items, { type: "endMarkedContent" } ] };
      },
    });
  }

  // Waits for releaseText() while fakePdf holds back this page's text.
  #hold(pageNumber: number): Promise<void> {
    if (!fakePdf.holdText && pageNumber < (fakePdf.holdTextFrom ?? Infinity)) {
      return Promise.resolve();
    }
    this.#held ??= new Promise(resolve => {
      const releaseOthers = fakePdf.releaseText;
      fakePdf.releaseText = () => {
        releaseOthers?.();
        resolve();
      };
    });
    return this.#held;
  }
}

// PDF.js's event bus. A listener given a signal is removed when the signal aborts.
class FakeEventBus {
  readonly #listeners = new Map<string, Listener[]>();

  on(name: string, listener: Listener, options?: { signal?: AbortSignal }): void {
    this.#listeners.set(name, [ ...this.#listeners.get(name) ?? [], listener ]);
    options?.signal?.addEventListener("abort", () => {
      this.#listeners.set(name, (this.#listeners.get(name) ?? []).filter(other => other !== listener));
    });
  }

  dispatch(name: string, event: object = {}): void {
    for (const listener of this.#listeners.get(name) ?? []) {
      (listener as (event: object) => void)(event);
    }
  }
}

// A page as the viewer holds it: its text layer, once drawn, and its scale and width at that scale.
interface FakePageView {
  div: HTMLDivElement;
  textLayer: { div: HTMLDivElement } | null;
  readonly scale: number;
  readonly viewport: { readonly width: number };
}

// PDF.js's viewer. It puts an element per page in the container, tells the bus as it shows a page or
// zooms, and draws the text layers of the pages shown.
class FakePDFViewer {
  readonly eventBus: FakeEventBus;
  readonly container: HTMLElement;
  readonly removePageBorders: boolean;
  readonly abortSignal: AbortSignal | undefined;
  doc: FakeDocument | null = null;
  readonly linkService: FakePDFLinkService;
  readonly annotationEditorMode: number | undefined;
  findController: FakePDFFindController | null;
  #pageViews: FakePageView[] = [];
  #page = 1;
  #scale: string | number = "auto";

  constructor({ container, eventBus, linkService, findController = null, removePageBorders = false, abortSignal,
    annotationEditorMode }: {
    container: HTMLElement;
    eventBus: FakeEventBus;
    linkService: FakePDFLinkService;
    findController?: FakePDFFindController | null;
    removePageBorders?: boolean;
    abortSignal?: AbortSignal;
    annotationEditorMode?: number;
  }) {
    this.container = container;
    // Laid out as wide as the test says, which jsdom does not do.
    Object.defineProperty(container, "clientWidth", { configurable: true, get: () => fakePdf.frameWidth });
    this.eventBus = eventBus;
    this.linkService = linkService;
    this.removePageBorders = removePageBorders;
    this.abortSignal = abortSignal;
    this.annotationEditorMode = annotationEditorMode;
    // As PDF.js does, only for a find controller given as the viewer is built.
    this.findController = findController;
    if (findController !== null) {
      findController.onIsPageVisible = (pageNumber: number) => pageNumber === this.#page;
    }
    fakePdf.viewers.push(this);
  }

  setDocument(doc: FakeDocument | null): void {
    this.doc = doc;
    this.#pageViews.forEach(pageView => pageView.div.remove());
    this.#pageViews = [];
    if (doc === null) {
      return;
    }
    const holder = this.container.firstElementChild ?? this.container;
    this.#pageViews = Array.from({ length: doc.numPages }, (_, index) => {
      const div = document.createElement("div");
      div.dataset.pageNumber = String(index + 1);
      holder.append(div);
      const scaleOf = () => this.#numericScale();
      return {
        div,
        textLayer: null,
        get scale() {
          return scaleOf();
        },
        get viewport() {
          return { width: PAGE_WIDTH * scaleOf() };
        },
      };
    });
    const init = () => {
      this.eventBus.dispatch("pagesinit");
      this.#drawShown();
    };
    if (fakePdf.holdPages) {
      fakePdf.releasePages = init;
    } else {
      queueMicrotask(init);
    }
  }

  get pagesCount(): number {
    return this.#pageViews.length;
  }

  getPageView(index: number): FakePageView | undefined {
    return this.#pageViews[index];
  }

  get currentPageNumber(): number {
    return this.#page;
  }

  set currentPageNumber(page: number) {
    if (!Number.isInteger(page)) {
      throw new Error("Invalid page number.");
    }
    if (page === this.#page) {
      return;
    }
    this.#page = page;
    this.eventBus.dispatch("pagechanging", { pageNumber: page });
    this.#updateViewArea();
    this.#drawShown();
  }

  get currentScaleValue(): string {
    return String(this.#scale);
  }

  set currentScaleValue(scale: string | number) {
    fakePdf.scales.push(scale);
    this.#scale = scale;
    this.eventBus.dispatch("scalechanging", { scale: this.#numericScale() });
    this.#updateViewArea();
    this.findController?.redrawMatch();
    // PDF.js keeps a page's text layer when zooming, and says it is drawn again.
    this.#pageViews.forEach((pageView, index) => {
      if (pageView.textLayer !== null) {
        this.eventBus.dispatch("textlayerrendered", { source: pageView, pageNumber: index + 1 });
      }
    });
  }

  get currentScale(): number {
    return this.#numericScale();
  }

  set currentScale(scale: number) {
    this.currentScaleValue = scale;
  }

  increaseScale(): void {
    this.currentScaleValue = this.#numericScale() * 2;
  }

  decreaseScale(): void {
    this.currentScaleValue = this.#numericScale() / 2;
  }

  #numericScale(): number {
    return typeof this.#scale === "number" ? this.#scale : 1;
  }

  // Draws the text of every page not drawn yet, or of the page shown only, once the change that shows it is
  // done, as PDF.js does.
  #drawShown(): void {
    const draw = () => {
      this.#pageViews.forEach((pageView, index) => {
        if (pageView.textLayer === null && (!fakePdf.drawShownPageOnly || index + 1 === this.#page)) {
          this.#drawText(pageView, index + 1);
        }
      });
    };
    if (fakePdf.holdDrawing) {
      fakePdf.heldDrawing.push(draw);
    } else {
      queueMicrotask(draw);
    }
  }

  #drawText(pageView: FakePageView, pageNumber: number): void {
    const div = document.createElement("div");
    div.className = "textLayer";
    for (const line of (this.doc?.pages[pageNumber - 1] ?? "").split("\n")) {
      // As in PDF.js, only a piece with text is drawn, in a generic font. For an empty piece, only its line
      // break is kept.
      if (line !== "") {
        const span = document.createElement("span");
        span.textContent = line;
        span.setAttribute("role", "presentation");
        span.style.fontFamily = "sans-serif";
        div.append(span);
      }
      div.append(document.createElement("br"));
    }
    div.getBoundingClientRect = () => new DOMRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    pageView.div.append(div);
    pageView.textLayer = { div };
    this.eventBus.dispatch("textlayerrendered", { source: pageView, pageNumber });
  }

  #updateViewArea(): void {
    this.eventBus.dispatch("updateviewarea", {
      location: { pdfOpenParams: `#page=${this.#page}&zoom=${this.#scale},0,0` },
    });
  }
}

class FakePDFLinkService {
  readonly externalLinkTarget: number | null;
  pdfViewer: FakePDFViewer | null = null;
  pdfDocument: FakeDocument | null = null;

  constructor({ externalLinkTarget = null }: { eventBus: FakeEventBus; externalLinkTarget?: number | null }) {
    this.externalLinkTarget = externalLinkTarget;
  }

  get page(): number {
    return this.pdfViewer?.currentPageNumber ?? 1;
  }

  set page(page: number) {
    if (this.pdfViewer !== null) {
      this.pdfViewer.currentPageNumber = page;
    }
  }

  setViewer(viewer: FakePDFViewer): void {
    this.pdfViewer = viewer;
  }

  setDocument(doc: FakeDocument | null): void {
    this.pdfDocument = doc;
  }

  setHash(hash: string): void {
    fakePdf.hashes.push(hash);
    const params = new URLSearchParams(hash);
    const zoom = params.get("zoom")?.split(",")[0] ?? "auto";
    if (this.pdfViewer !== null) {
      this.pdfViewer.currentScaleValue = Number.isNaN(Number(zoom)) ? zoom : Number(zoom);
      this.pdfViewer.currentPageNumber = Number(params.get("page"));
    }
  }
}

interface FindEvent {
  type: string;
  query: string;
  findPrevious: boolean;
}

// PDF.js's search. It finds every match of the query in the pages' text, ignoring case. It goes to the
// first match from the page shown, then to the next or previous one each time it is asked again, wrapping
// round. It says it is pending, then how it went, sets the link service's page to the match, and asks for
// the match to be scrolled into view.
class FakePDFFindController {
  _linkService: FakePDFLinkService;
  _eventBus: FakeEventBus;
  _selected = { pageIdx: -1, matchIdx: -1 };
  _scrollMatches = false;
  _dirtyMatch = false;
  onIsPageVisible: ((pageNumber: number) => boolean) | undefined = undefined;
  #matches: { pageIdx: number; matchIdx: number }[] = [];
  #position = -1;

  constructor({ linkService, eventBus }: { linkService: FakePDFLinkService; eventBus: FakeEventBus }) {
    this._linkService = linkService;
    this._eventBus = eventBus;
    eventBus.on("find", (event: FindEvent) => {
      fakePdf.finds.push({ type: event.type, query: event.query, findPrevious: event.findPrevious });
      this.#find(event);
    });
  }

  // The matches on each page searched so far, by page: none before the search has searched any.
  get pageMatches(): number[][] | undefined {
    const searched = fakePdf.pagesSearched ?? this.#pages.length;
    if (searched === 0) {
      return undefined;
    }
    return this.#pages.slice(0, searched)
      .map((_, pageIdx) => this.#matches.filter(match => match.pageIdx === pageIdx).map(({ matchIdx }) => matchIdx));
  }

  get #pages(): string[] {
    return this._linkService.pdfDocument?.pages ?? fakePdf.pages;
  }

  scrollMatchIntoView(_params: { element: HTMLElement; pageIndex: number; matchIndex: number }): void {
    // Nothing to scroll in the stand-in
  }

  #find(event: FindEvent): void {
    const { type, query, findPrevious } = event;
    const count = (current: number) => ({ matchesCount: { current, total: this.#matches.length } });
    this._eventBus.dispatch("updatefindcontrolstate", { state: FindState.PENDING, ...count(0) });
    if (type === "" && query !== "" && fakePdf.holdSearch) {
      this._dirtyMatch = true;
      fakePdf.releaseSearch = () => {
        fakePdf.holdSearch = false;
        this._dirtyMatch = false;
        this.#find(event);
      };
      return;
    }
    if (type === "") {
      this.#matches = query === ""
        ? []
        : this.#pages.flatMap((text, pageIdx) => text.toLowerCase().split(query.toLowerCase())
          .slice(1)
          .map((_, matchIdx) => ({ pageIdx, matchIdx })));
      if (query === "") {
        return;
      }
      const from = this._linkService.page - 1;
      const next = this.#matches.findIndex(match => match.pageIdx >= from);
      this.#position = next < 0 ? 0 : next;
    } else {
      this.#position += findPrevious ? -1 : 1;
    }
    if (this.#matches.length === 0) {
      this._eventBus.dispatch("updatefindcontrolstate", { state: FindState.NOT_FOUND, ...count(0) });
      return;
    }
    const wrapped = this.#position < 0 || this.#position >= this.#matches.length;
    this.#position = (this.#position + this.#matches.length) % this.#matches.length;
    this._selected = this.#matches[this.#position];
    this._eventBus.dispatch("updatefindmatchescount", count(this.#position + 1));
    const state = wrapped ? FindState.WRAPPED : FindState.FOUND;
    this._eventBus.dispatch("updatefindcontrolstate", { state, ...count(this.#position + 1) });
    this._scrollMatches = true;
    this._linkService.page = this._selected.pageIdx + 1;
    this.redrawMatch();
  }

  // Drawing the text of the match's page, as zooming does, asks for the match to be scrolled into view,
  // each time.
  redrawMatch(): void {
    const { pageIdx, matchIdx } = this._selected;
    if (pageIdx < 0) {
      return;
    }
    const element = document.createElement("span");
    element.getBoundingClientRect = () => new DOMRect(0, MATCH_TOP, 100, 20);
    this.scrollMatchIntoView({ element, pageIndex: pageIdx, matchIndex: matchIdx });
  }
}

// PDF.js's handle on a worker, holding the browser worker it talks to.
export class FakePDFWorker {
  readonly port: unknown;

  constructor({ port }: { port?: unknown } = {}) {
    this.port = port;
  }

  static create(params: { port?: unknown }): FakePDFWorker {
    return new FakePDFWorker(params);
  }
}

// Opens the document fetched from a URL, or fails as fakePdf says. A worker whose script never ran never
// answers, so the open never settles.
function openDocument(url: string, worker: unknown): Promise<FakeDocument> {
  const port = worker instanceof FakePDFWorker ? worker.port : undefined;
  if (port instanceof FakeWorker && !port.ran) {
    return new Promise(() => undefined);
  }
  if (fakePdf.openFailure !== undefined) {
    return Promise.reject(fakePdf.openFailure);
  }
  return Promise.resolve().then(() => {
    fakePdf.opened++;
    return new FakeDocument(fakePdf.documents[url] ?? fakePdf.pages);
  });
}

// What vi.mock("pdfjs-dist", ...) hands the viewer in place of the real module.
// PDF.js's own values for the editor modes and link targets the viewer names.
export const ANNOTATION_EDITOR_TYPE = { DISABLE: -1, NONE: 0 } as const;
export const LINK_TARGET = { NONE: 0, SELF: 1, BLANK: 2 } as const;

export function createPdfjsModule() {
  return {
    AnnotationEditorType: ANNOTATION_EDITOR_TYPE,
    GlobalWorkerOptions: { workerSrc: "" },
    PDFWorker: FakePDFWorker,
    getDocument: (options: { data: ArrayBuffer; worker?: unknown }) => {
      fakePdf.openOptions.push(options);
      fakePdf.workers.push(options.worker);
      const url = new TextDecoder().decode(options.data);
      return {
        promise: openDocument(url, options.worker),
        destroy: () => {
          fakePdf.destroyedTasks++;
          return Promise.resolve();
        },
      };
    },
  };
}

// What vi.mock("pdfjs-dist/web/pdf_viewer.mjs", ...) hands the viewer in place of the real module.
export function createViewerModule() {
  return {
    EventBus: FakeEventBus,
    FindState,
    LinkTarget: LINK_TARGET,
    PDFFindController: FakePDFFindController,
    PDFLinkService: FakePDFLinkService,
    PDFViewer: FakePDFViewer,
  };
}
