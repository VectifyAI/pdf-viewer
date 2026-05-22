import type { PageViewport } from "pdfjs-dist";
import type { PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

import { useExternalEffect } from "../hooks/use-external-effect";
import { bboxToViewportRect } from "../lib/coords";
import type { BBox, HighlightRenderInfo } from "../types";

/**
 * Snapshot of what we need to position the overlay during a single render.
 * Lives in component state because the overlay must re-render whenever pdf.js
 * mutates the underlying `.page` DOM — `pagerendered`, `scalechanging`, and
 * `rotationchanging` all force a recompute.
 *
 * `pageContainer` is tracked separately from `portalTarget` for two reasons:
 *  - `IntersectionObserver` needs the per-page element (it leaves the LRU
 *    buffer independently of the viewer scroll position).
 *  - The portal target is the **stable** outer container — never touched by
 *    pdf.js — so the overlay survives `PDFPageView.reset()` (which removes
 *    every per-page child except the whitelisted canvas/text/annotation
 *    layers).
 */
interface OverlaySnapshot {
  pageContainer: HTMLElement;
  portalTarget: HTMLElement;
  viewport: PageViewport;
}

/**
 * CSS-pixel position of the overlay in `portalTarget`'s content coordinate
 * space. Re-derived every refresh so the overlay tracks rotation, zoom, and
 * page-position changes without ever caching stale geometry.
 */
interface OverlayPlacement {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface HighlightOverlayProps {
  /**
   * Live pdf.js viewer instance. `null` is permitted only during the brief
   * window where the document has loaded but the viewer's internal
   * `_pages` array has not been populated; the overlay simply renders nothing.
   */
  pdfViewer: PDFViewer | null;
  /** 1-based page number on which to draw the highlight. */
  page: number;
  /** Normalized bounding box (top-left origin, Y down, 0..1000). */
  bbox: BBox;
  /**
   * When `true`, fade the overlay out (drives `opacity` to 0). Used by the
   * auto-fade path in `PdfViewer`: parent sets `fading` after
   * `autoFadeAfterMs` and unmounts the overlay after the fade completes.
   */
  fading?: boolean;
  /**
   * Duration of the `opacity` CSS transition in ms. Active in both the
   * initial show (snap to 1) and the fade-out (drop to 0). Default: `1000`.
   */
  fadeDurationMs?: number;
  /**
   * Optional consumer override: replace the default `.pdfv-highlight` div
   * with arbitrary JSX. Receives the computed placement / fade state so the
   * consumer doesn't need to re-derive geometry.
   */
  renderHighlight?: (info: HighlightRenderInfo) => ReactNode;
}

/**
 * Single-region highlight overlay.
 *
 * **Why portal to the outer container, not to the page `.div`:** pdf.js's
 * `PDFPageView.update({ rotation, scale })` runs `reset()` on every rotation
 * and zoom change. That `reset()` iterates the page div's children and calls
 * `node.remove()` on anything that isn't in its whitelist (canvasWrapper,
 * textLayer, annotationLayer, annotationEditorLayer, xfaLayer). A
 * `.pdfv-highlight` child portalled into the page div is **not** on that
 * whitelist, so pdf.js wipes it the moment the user rotates or zooms — and
 * React's portal commit does not re-attach a host node that was externally
 * detached.
 *
 * Solving this with "portal to the page div but also re-insert on
 * `pagerendered`" is fragile (we'd be racing pdf.js's mutators on every
 * frame). Instead we portal into `pdfViewer.container` — the outermost
 * scrollable host that pdf.js never garbage-collects within a session — and
 * compute the overlay's absolute pixel position in that container's content
 * coordinate space. `getBoundingClientRect` plus the container's
 * scrollTop/scrollLeft does the translation; this also automatically handles
 * any CSS transform pdf.js applies during a zoom transition.
 *
 * Why subscribe to three events:
 * - `pagerendered { pageNumber }` — the target page's canvas was (re)built;
 *   its position inside the container or viewport scale may have shifted.
 * - `scalechanging` — zoom changes the viewport's `width`/`height` AND the
 *   page div's position via flow re-layout.
 * - `rotationchanging` — rotation changes the viewport transform.
 *
 * We do NOT subscribe to `pagechanging`: scrolling does not affect overlay
 * geometry, only visibility, which `IntersectionObserver` covers.
 */
export function HighlightOverlay({
  pdfViewer,
  page,
  bbox,
  fading = false,
  fadeDurationMs = 1000,
  renderHighlight,
}: HighlightOverlayProps) {
  const [snapshot, setSnapshot] = useState<OverlaySnapshot | null>(null);
  const [isInView, setIsInView] = useState(true);

  // 1. Subscribe to pdf.js events and refresh the snapshot whenever pdf.js
  //    finishes rendering the target page or changes the viewport's geometry.
  useExternalEffect(() => {
    if (!pdfViewer) {
      return;
    }
    const eventBus = pdfViewer.eventBus;

    const refresh = () => {
      const next = readPageSnapshot(pdfViewer, page);
      // Object identity matters here only as a re-render trigger — the page
      // container and viewport can be the same instance across events when
      // pdf.js reuses an existing `PDFPageView`. We always `setSnapshot` so
      // a re-render is queued; React's bail-out protects against churn for
      // `null === null` runs.
      setSnapshot(next);
    };

    refresh();

    const handlePageRendered = (evt: { pageNumber?: number } | undefined) => {
      if (evt?.pageNumber === page) {
        refresh();
      }
    };
    const handleViewportChange = () => {
      refresh();
    };

    eventBus.on("pagerendered", handlePageRendered);
    eventBus.on("scalechanging", handleViewportChange);
    eventBus.on("rotationchanging", handleViewportChange);

    return () => {
      eventBus.off("pagerendered", handlePageRendered);
      eventBus.off("scalechanging", handleViewportChange);
      eventBus.off("rotationchanging", handleViewportChange);
    };
  }, [pdfViewer, page]);

  // 2. Track whether the page container is currently rendered (i.e. inside
  //    the pdfjs buffer). When a page leaves the LRU buffer pdfjs replaces
  //    its `.div` with a lighter placeholder; we hide the overlay so we
  //    never reference a detached node and so memory stays bounded.
  useExternalEffect(() => {
    const target = snapshot?.pageContainer;
    if (!target) {
      setIsInView(false);
      return;
    }
    // Some test runners (jsdom) lack IntersectionObserver entirely. In that
    // case fall back to "always in view"; the consumer can polyfill if a
    // more precise behavior is needed.
    if (typeof IntersectionObserver === "undefined") {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsInView(entry.isIntersecting);
        }
      },
      // Same `rootMargin` strategy pdfjs uses for its own page visibility:
      // a generous vertical buffer so the overlay is ready before the page
      // scrolls into view.
      { rootMargin: "200px 0px 200px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [snapshot]);

  if (!snapshot || !isInView) {
    return null;
  }

  const placement = computePlacement(snapshot, bbox);
  // Consumer-supplied renderer wins; the default is the built-in
  // `.pdfv-highlight` div with the CSS-variable-driven appearance.
  const node = renderHighlight ? (
    renderHighlight({ page, bbox, rect: placement, fading, fadeDurationMs })
  ) : (
    <div
      className="pdfv-highlight"
      data-pdfv-highlight-page={page}
      data-pdfv-highlight-fading={fading ? "" : undefined}
      style={{
        left: `${placement.left}px`,
        top: `${placement.top}px`,
        width: `${placement.width}px`,
        height: `${placement.height}px`,
        opacity: fading ? 0 : 1,
        transition: `opacity ${fadeDurationMs}ms ease-out`,
      }}
    />
  );
  if (node === null || node === undefined) {
    return null;
  }
  return createPortal(node, snapshot.portalTarget);
}

/**
 * Read the current `PDFPageView` for the given 1-based page and pull out the
 * three things the overlay needs to render: the per-page `.div` (used for
 * intersection tracking + geometry translation), the stable outer container
 * (used as the portal target), and the `PageViewport` for coordinate math.
 *
 * pdf.js may report a page view before it has fully initialized; we treat
 * "missing viewport" and "missing div" as "not ready yet" rather than as an
 * error, because the overlay will retry on the next `pagerendered` event.
 *
 * `pdfViewer.container` is set in the `PDFViewer` constructor and is the
 * same DOM element React owns via `PdfCanvasHost`'s `ref`. It is never
 * replaced or detached during a session; only `setDocument` (which our
 * parent reacts to by remounting via `key`) clears its descendants.
 */
function readPageSnapshot(pdfViewer: PDFViewer, page: number): OverlaySnapshot | null {
  // pdf.js indexes `_pages` 0-based; `getPageView` accepts the index and
  // returns the `PDFPageView` (or `undefined`).
  const pageView = pdfViewer.getPageView(page - 1) as
    | { div?: HTMLElement; viewport?: PageViewport }
    | undefined;
  if (!pageView) {
    return null;
  }
  const div = pageView.div;
  const viewport = pageView.viewport;
  // `PDFViewer.container` is the stable outer scrollable host set in the
  // constructor (typed `HTMLDivElement` in pdfjs-dist's d.ts). pdf.js never
  // detaches or replaces it within a session; only `setDocument` clears its
  // descendants, and our parent component reacts to that by remounting.
  const portalTarget = pdfViewer.container;
  if (!div || !viewport || !portalTarget) {
    return null;
  }
  return { pageContainer: div, portalTarget, viewport };
}

/**
 * Translate `bbox` (page-local, normalized) into the portal target's content
 * coordinate space.
 *
 * `bboxToViewportRect` returns CSS-pixel offsets relative to the page
 * `div`'s top-left corner. To position the overlay inside the **outer
 * container** instead, we measure where the page sits in the container's
 * visual frame using `getBoundingClientRect`, then add the container's
 * scroll offsets so the result is in the same coordinate system as the
 * page div itself (i.e. an absolutely-positioned child of the scrollable
 * container that scrolls naturally with its content).
 *
 * `getBoundingClientRect` is preferable to walking `offsetParent` chains
 * because it transparently handles any CSS transform pdf.js applies during
 * a `cssTransform` zoom transition — the rect always reflects what the
 * user actually sees on screen.
 *
 * When the layout hasn't settled (e.g. during a `cssTransform` zoom), the
 * page and container rects can be zero. The resulting placement is still a
 * valid CSS rect; the next `pagerendered`/`scalechanging` event will trigger
 * another refresh with up-to-date numbers. Returning early in that case
 * would hide the overlay during the transition, which is worse than landing
 * it briefly at (0, 0).
 */
function computePlacement(snapshot: OverlaySnapshot, bbox: BBox): OverlayPlacement {
  const { pageContainer, portalTarget, viewport } = snapshot;
  // Reads from the live DOM. Safe because this function runs during render
  // (the snapshot was committed in an effect), and pdf.js never blocks
  // synchronously between the snapshot capture and our read.
  const containerRect = portalTarget.getBoundingClientRect();
  const pageRect = pageContainer.getBoundingClientRect();
  const rect = bboxToViewportRect(viewport, bbox);
  const pageOffsetLeft = pageRect.left - containerRect.left + portalTarget.scrollLeft;
  const pageOffsetTop = pageRect.top - containerRect.top + portalTarget.scrollTop;
  return {
    left: pageOffsetLeft + rect.left,
    top: pageOffsetTop + rect.top,
    width: rect.width,
    height: rect.height,
  };
}
