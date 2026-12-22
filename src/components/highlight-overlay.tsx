import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { useExternalEffect } from "../hooks/use-external-effect";
import { bboxToViewportRect } from "../lib/coords";
import { pageOffsetIn } from "../lib/page-offset";
import type { PageViewport } from "../lib/pdfjs";
import type { PDFViewer } from "../lib/pdfjs-viewer";
import type { BBox, HighlightRenderInfo } from "../types";

/**
 * `pageContainer` is the per-page `.div` (used for IntersectionObserver and
 * geometry); `portalTarget` is the stable outer container (the portal
 * survives `PDFPageView.reset()` which wipes non-whitelisted page children).
 */
interface OverlaySnapshot {
  pageContainer: HTMLElement;
  portalTarget: HTMLElement;
  viewport: PageViewport;
}

interface OverlayPlacement {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface HighlightOverlayProps {
  pdfViewer: PDFViewer | null;
  page: number;
  bbox: BBox;
  fading?: boolean;
  fadeDurationMs?: number;
  renderHighlight?: (info: HighlightRenderInfo) => ReactNode;
}

/**
 * Single-region highlight.
 *
 * Portals into `pdfViewer.container` (NOT the per-page `.div`): pdf.js's
 * `PDFPageView.update()` runs `reset()` on every rotation/zoom which removes
 * non-whitelisted children, and React doesn't re-attach externally detached
 * portal hosts. The outer container is never replaced within a session.
 * Position is computed in container content-coords via `getBoundingClientRect`
 * + `scrollTop/Left`, which also tracks pdf.js's `cssTransform` zoom.
 *
 * Subscribes to `pagerendered`/`scalechanging`/`rotationchanging` — anything
 * that can shift page geometry. NOT `pagechanging`: scrolling only affects
 * visibility, which `IntersectionObserver` handles.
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

  useExternalEffect(() => {
    if (!pdfViewer) {
      return;
    }
    const eventBus = pdfViewer.eventBus;

    const refresh = () => {
      setSnapshot(readPageSnapshot(pdfViewer, page));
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

    // Pages also move without an event: a centred page when the container's
    // width changes but the scale does not, and the pages below one whose real
    // size replaces the size of page 1 that pdf.js assumed.
    const resizeObserver = new ResizeObserver(refresh);
    for (const element of [pdfViewer.container, pdfViewer.viewer]) {
      if (element) {
        resizeObserver.observe(element);
      }
    }

    return () => {
      eventBus.off("pagerendered", handlePageRendered);
      eventBus.off("scalechanging", handleViewportChange);
      eventBus.off("rotationchanging", handleViewportChange);
      resizeObserver.disconnect();
    };
  }, [pdfViewer, page]);

  // Hide the overlay when the page leaves pdf.js's LRU buffer — its `.div`
  // is replaced with a lighter placeholder.
  useExternalEffect(() => {
    const target = snapshot?.pageContainer;
    if (!target) {
      setIsInView(false);
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      // jsdom lacks IntersectionObserver; fall back to always-in-view.
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsInView(entry.isIntersecting);
        }
      },
      { rootMargin: "200px 0px 200px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [snapshot]);

  if (!snapshot || !isInView) {
    return null;
  }

  const placement = computePlacement(snapshot, bbox);
  const node = renderHighlight ? (
    renderHighlight({ page, bbox, rect: placement, fading, fadeDurationMs })
  ) : (
    <div
      className="pdfv-highlight"
      data-pdfv-highlight-page={page}
      data-pdfv-highlight-fading={fading ? "" : undefined}
      style={{
        position: "absolute",
        pointerEvents: "none",
        backgroundColor: "var(--pdfv-highlight-color, rgb(147 197 253 / 0.5))",
        borderRadius: 2,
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

// `null` means "not ready yet" — pdf.js can expose a `PDFPageView` before
// its viewport / div are populated; the next `pagerendered` retries.
function readPageSnapshot(pdfViewer: PDFViewer, page: number): OverlaySnapshot | null {
  const pageView = pdfViewer.getPageView(page - 1) as
    | { div?: HTMLElement; viewport?: PageViewport }
    | undefined;
  if (!pageView) {
    return null;
  }
  const div = pageView.div;
  const viewport = pageView.viewport;
  const portalTarget = pdfViewer.container;
  if (!div || !viewport || !portalTarget) {
    return null;
  }
  return { pageContainer: div, portalTarget, viewport };
}

/**
 * Bbox (page-local, normalized) → portal-target content coordinates.
 * `getBoundingClientRect` (vs walking `offsetParent`) transparently handles
 * pdf.js's `cssTransform` zoom transition. During unsettled layout the rects
 * can be zero — we still land a valid CSS rect and rely on the next
 * `pagerendered` / `scalechanging` to refresh.
 */
function computePlacement(snapshot: OverlaySnapshot, bbox: BBox): OverlayPlacement {
  const { pageContainer, portalTarget, viewport } = snapshot;
  const page = pageOffsetIn(portalTarget, pageContainer);
  const rect = bboxToViewportRect(viewport, bbox);
  return {
    left: page.left + rect.left,
    top: page.top + rect.top,
    width: rect.width,
    height: rect.height,
  };
}
