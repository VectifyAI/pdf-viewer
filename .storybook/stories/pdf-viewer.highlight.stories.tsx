import type { Meta, StoryObj } from "@storybook/react-vite";
import { type RefObject, useRef, useState } from "react";

import { type BBox, type PdfTextBlock, PdfViewer, type PdfViewerHandle } from "../../src";
import { useMountEffect } from "../../src/hooks/use-mount-effect";

// ---------------------------------------------------------------------------
// Story scaffolding
// ---------------------------------------------------------------------------
//
// The Phase 3 stories all share three concerns:
// 1. A list of bbox buttons that drive `scrollToRegion`.
// 2. A `clearHighlight` action.
// 3. Optional rotation / zoom controls so reviewers can manually verify the
//    overlay tracks both transforms (this is the visual contract that
//    coords.ts covers in tests).
//
// We keep one shell component (`HighlightShell`) and parameterize it for the
// eight stories required by phase-3-coords-highlight.md § 4.
//
// **No-useEffect note**: post-load side effects (apply initial rotation/zoom,
// kick off rapid-switch interval) live in dedicated child components that
// only mount AFTER the viewer reports `onLoadSuccess`. The child uses
// `useMountEffect`, so the side effect runs exactly once per ready-cycle and
// the parent shell is purely declarative.

interface HighlightShellProps {
  url: string;
  blocks: PdfTextBlock[];
  /** Show rotation / zoom toolbar controls. */
  showTransformControls?: boolean;
  /** Pre-set rotation, defaults to 0. Applied once when the viewer is ready. */
  initialRotation?: 0 | 90 | 180 | 270;
  /** Pre-set zoom, defaults to 1 (100%). Applied once when the viewer is ready. */
  initialZoom?: number;
  /**
   * Optional fixed delay (ms) between auto-fired `scrollToRegion` invocations
   * — drives the RapidSwitch story which iterates through every block.
   */
  rapidSwitchIntervalMs?: number;
  /** Forward to `<PdfViewer highlightAutoFadeMs>`. */
  highlightAutoFadeMs?: number;
  /** Forward to `<PdfViewer highlightFadeDurationMs>`. */
  highlightFadeDurationMs?: number;
  /** Forward to `<PdfViewer highlightTopOffset>`. */
  highlightTopOffset?: number;
  /** Forward to `<PdfViewer highlightTopOffsetRatio>`. */
  highlightTopOffsetRatio?: number;
}

function HighlightShell({
  url,
  blocks,
  showTransformControls = false,
  initialRotation = 0,
  initialZoom = 1,
  rapidSwitchIntervalMs,
  highlightAutoFadeMs,
  highlightFadeDurationMs,
  highlightTopOffset,
  highlightTopOffsetRatio,
}: HighlightShellProps) {
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [activeBlock, setActiveBlock] = useState<string | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(initialRotation);
  const [zoom, setZoom] = useState(initialZoom);
  const [ready, setReady] = useState(false);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "grid",
        gridTemplateColumns: "260px 1fr",
        gap: 0,
        fontFamily: "system-ui, -apple-system, sans-serif",
        background: "#f5f5f7",
      }}
    >
      <aside
        style={{
          padding: 16,
          borderRight: "1px solid #e5e7eb",
          background: "#fff",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <h2 style={{ margin: "0 0 4px", fontSize: 14, fontWeight: 600 }}>Blocks</h2>
        {blocks.map((block) => {
          const page = getBlockPage(block);
          const isActive = activeBlock === block.block_id;
          return (
            <button
              key={block.block_id}
              type="button"
              data-block-id={block.block_id}
              onClick={() => {
                viewerRef.current?.scrollToRegion(page, block.bbox);
                setActiveBlock(block.block_id);
              }}
              style={{
                padding: "8px 10px",
                borderRadius: 6,
                border: isActive ? "1px solid #2563eb" : "1px solid #e5e7eb",
                background: isActive ? "rgb(219 234 254)" : "#fff",
                cursor: "pointer",
                textAlign: "left",
                fontSize: 12,
                color: "#1f2937",
              }}
            >
              <div
                style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#6b7280" }}
              >
                p{page} · [{block.bbox.join(",")}]
              </div>
              {block.text ? <div style={{ marginTop: 2 }}>{truncate(block.text, 70)}</div> : null}
            </button>
          );
        })}
        <button
          type="button"
          data-testid="clear-highlight"
          onClick={() => {
            viewerRef.current?.clearHighlight();
            setActiveBlock(null);
          }}
          style={{
            marginTop: 4,
            padding: "8px 10px",
            borderRadius: 6,
            border: "1px solid #f59e0b",
            background: "#fffbeb",
            cursor: "pointer",
            textAlign: "left",
            fontSize: 12,
            color: "#92400e",
          }}
        >
          clearHighlight()
        </button>

        {showTransformControls ? (
          <>
            <h2 style={{ margin: "12px 0 4px", fontSize: 14, fontWeight: 600 }}>Rotation</h2>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {[0, 90, 180, 270].map((r) => (
                <button
                  key={r}
                  type="button"
                  data-rotation={r}
                  onClick={() => {
                    const next = r as 0 | 90 | 180 | 270;
                    viewerRef.current?.setRotation(next);
                    setRotation(next);
                  }}
                  style={{
                    flex: 1,
                    padding: "6px 8px",
                    borderRadius: 6,
                    border: rotation === r ? "1px solid #2563eb" : "1px solid #e5e7eb",
                    background: rotation === r ? "rgb(219 234 254)" : "#fff",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  {r}°
                </button>
              ))}
            </div>
            <h2 style={{ margin: "12px 0 4px", fontSize: 14, fontWeight: 600 }}>Zoom</h2>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {[0.5, 1, 1.5, 2].map((z) => (
                <button
                  key={z}
                  type="button"
                  data-zoom={z}
                  onClick={() => {
                    viewerRef.current?.setZoom(z);
                    setZoom(z);
                  }}
                  style={{
                    flex: 1,
                    padding: "6px 8px",
                    borderRadius: 6,
                    border: zoom === z ? "1px solid #2563eb" : "1px solid #e5e7eb",
                    background: zoom === z ? "rgb(219 234 254)" : "#fff",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  {Math.round(z * 100)}%
                </button>
              ))}
            </div>
          </>
        ) : null}
      </aside>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer
          ref={viewerRef}
          url={url}
          onLoadSuccess={() => setReady(true)}
          highlightAutoFadeMs={highlightAutoFadeMs}
          highlightFadeDurationMs={highlightFadeDurationMs}
          highlightTopOffset={highlightTopOffset}
          highlightTopOffsetRatio={highlightTopOffsetRatio}
        />
        {ready ? (
          <PostLoadActions
            viewerRef={viewerRef}
            initialRotation={initialRotation}
            initialZoom={initialZoom}
            rapidSwitchBlocks={rapidSwitchIntervalMs != null ? blocks : null}
            rapidSwitchIntervalMs={rapidSwitchIntervalMs}
            onActiveBlockChange={setActiveBlock}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Headless companion that runs the "viewer ready" side effects exactly once.
 *
 * Lives as a separate component so it mounts AFTER `onLoadSuccess` fires —
 * the parent shell gates it with a conditional render. That lets us use
 * `useMountEffect` (the only sanctioned effect wrapper in this codebase)
 * instead of `useEffect` with a `ready` dependency, which would otherwise
 * be a Rule 1 / Rule 4 violation per `no-useeffect`.
 *
 * The component renders nothing; it exists purely to host an external sync
 * effect that targets the pdf.js viewer.
 */
interface PostLoadActionsProps {
  viewerRef: RefObject<PdfViewerHandle | null>;
  initialRotation: 0 | 90 | 180 | 270;
  initialZoom: number;
  /**
   * When non-null, iterate this list and fire one `scrollToRegion` per tick
   * at `rapidSwitchIntervalMs` until exhausted. The RapidSwitch story uses
   * this to exercise the "no residue" invariant.
   */
  rapidSwitchBlocks: PdfTextBlock[] | null;
  rapidSwitchIntervalMs: number | undefined;
  onActiveBlockChange: (id: string | null) => void;
}

function PostLoadActions({
  viewerRef,
  initialRotation,
  initialZoom,
  rapidSwitchBlocks,
  rapidSwitchIntervalMs,
  onActiveBlockChange,
}: PostLoadActionsProps) {
  useMountEffect(() => {
    const viewer = viewerRef.current;
    viewer?.setRotation(initialRotation);
    viewer?.setZoom(initialZoom);

    if (!rapidSwitchBlocks || rapidSwitchIntervalMs == null) {
      return;
    }
    let idx = 0;
    const handle = window.setInterval(() => {
      const block = rapidSwitchBlocks[idx];
      if (block) {
        viewer?.scrollToRegion(getBlockPage(block), block.bbox);
        onActiveBlockChange(block.block_id);
      }
      idx += 1;
      if (idx >= rapidSwitchBlocks.length) {
        window.clearInterval(handle);
      }
    }, rapidSwitchIntervalMs);
    return () => window.clearInterval(handle);
  });
  return null;
}

// `PdfTextBlock` is page-agnostic in the public API (bboxes are normalized
// to a single page each, but the block itself doesn't carry the page index).
// For the stories we encode the page in `block_id` as `p<N>-<slug>` so the
// shell can sort and tag them. A consumer would normally pair `(page, bbox)`
// in its own structure.
function getBlockPage(block: PdfTextBlock): number {
  const match = block.block_id.match(/^p(\d+)-/);
  return match ? Number(match[1]) : 1;
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// ---------------------------------------------------------------------------
// Block fixtures
// ---------------------------------------------------------------------------
//
// `bbox` values are eyeballed against the fixture PDF (3 pages of A4 with
// titles around y=80-120 norm and body paragraphs at y=160-360 norm). They
// are not pixel-perfect because the visual contract is just "the overlay
// covers a sensible chunk of the block"; coords.ts handles the precise math.

const PAGE1_TITLE: BBox = [120, 100, 380, 150];
const PAGE1_PARA1: BBox = [120, 160, 700, 195];
const PAGE1_PARA2: BBox = [120, 200, 700, 235];
const PAGE2_TITLE: BBox = [120, 100, 380, 150];
const PAGE2_PARA: BBox = [120, 160, 800, 280];
const PAGE3_TITLE: BBox = [120, 100, 380, 150];
const PAGE3_LINK: BBox = [120, 320, 500, 360];
const FULL_PAGE: BBox = [0, 0, 1000, 1000];
const ZERO_AREA: BBox = [500, 500, 500, 500];

const BASIC_BLOCKS: PdfTextBlock[] = [
  { block_id: "p1-title", bbox: PAGE1_TITLE, text: "Page One title" },
  { block_id: "p1-para1", bbox: PAGE1_PARA1, text: "First paragraph on page 1" },
  { block_id: "p1-para2", bbox: PAGE1_PARA2, text: "Second paragraph on page 1" },
];

const MULTIPAGE_BLOCKS: PdfTextBlock[] = [
  { block_id: "p1-title", bbox: PAGE1_TITLE, text: "Page One title" },
  { block_id: "p2-title", bbox: PAGE2_TITLE, text: "Page Two title" },
  { block_id: "p2-para", bbox: PAGE2_PARA, text: "Page 2 body paragraph" },
  { block_id: "p3-title", bbox: PAGE3_TITLE, text: "Page Three title" },
  { block_id: "p3-link", bbox: PAGE3_LINK, text: "URL annotation row" },
];

const ROTATION_BLOCKS: PdfTextBlock[] = [
  { block_id: "p1-para1", bbox: PAGE1_PARA1, text: "Rotation target" },
];

const ZOOM_BLOCKS: PdfTextBlock[] = [
  { block_id: "p1-para1", bbox: PAGE1_PARA1, text: "Zoom target" },
];

const FULL_PAGE_BLOCKS: PdfTextBlock[] = [
  { block_id: "p1-full", bbox: FULL_PAGE, text: "Covers the entire first page" },
];

const ZERO_AREA_BLOCKS: PdfTextBlock[] = [
  { block_id: "p1-zero", bbox: ZERO_AREA, text: "Zero-area bbox — overlay collapses" },
];

const RAPID_SWITCH_BLOCKS: PdfTextBlock[] = Array.from({ length: 10 }, (_, i) => ({
  block_id: `p${(i % 3) + 1}-rapid-${i}`,
  bbox: [100 + i * 30, 150 + i * 30, 300 + i * 30, 300 + i * 30] as BBox,
  text: `rapid #${i + 1}`,
}));

// ---------------------------------------------------------------------------
// Storybook entries
// ---------------------------------------------------------------------------

const meta: Meta<typeof HighlightShell> = {
  title: "Highlight",
  component: HighlightShell,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof HighlightShell>;

/**
 * Click a block on the left to scroll to the corresponding region and show
 * the blue overlay. Click `clearHighlight()` to remove it.
 */
export const Basic: Story = {
  args: {
    url: "/sample.pdf",
    blocks: BASIC_BLOCKS,
  },
};

/**
 * Same block under each of the four rotations. Toggle the buttons in the
 * sidebar — the overlay should track the bbox after each rotation event.
 */
export const Rotation: Story = {
  args: {
    url: "/sample.pdf",
    blocks: ROTATION_BLOCKS,
    showTransformControls: true,
  },
};

/**
 * Same block at 50% / 100% / 150% / 200% zoom. The overlay should scale
 * proportionally without drifting away from the text region.
 */
export const Zoom: Story = {
  args: {
    url: "/sample.pdf",
    blocks: ZOOM_BLOCKS,
    showTransformControls: true,
  },
};

/**
 * Click through blocks on different pages. Each click should replace the
 * previous overlay — there must never be more than one `.pdfv-highlight`
 * element in the DOM at any time.
 */
export const MultiPage: Story = {
  args: {
    url: "/sample.pdf",
    blocks: MULTIPAGE_BLOCKS,
  },
};

/**
 * Edge case: a bbox that spans the entire `[0, 1000]² ` region. The overlay
 * should perfectly cover the whole rendered page.
 */
export const EdgeCaseFullPage: Story = {
  name: "EdgeCase / FullPage",
  args: {
    url: "/sample.pdf",
    blocks: FULL_PAGE_BLOCKS,
  },
};

/**
 * Edge case: a zero-area bbox. `bboxToPdfDestArray` falls back to anchoring
 * at the bbox `y0`, and the overlay degenerates to a 0×0 rect (which the
 * browser doesn't render). Crucially, nothing throws.
 */
export const EdgeCaseZeroArea: Story = {
  name: "EdgeCase / ZeroArea",
  args: {
    url: "/sample.pdf",
    blocks: ZERO_AREA_BLOCKS,
  },
};

/**
 * Highlight → clearHighlight transition. Reviewer flow: pick any block,
 * press `clearHighlight()`, verify the overlay is gone.
 */
export const ClearHighlight: Story = {
  args: {
    url: "/sample.pdf",
    blocks: BASIC_BLOCKS,
  },
};

/**
 * Auto-fires `scrollToRegion` for 10 different bboxes at 100ms intervals.
 * After completion only the LAST overlay must be present — no ghosts, no
 * duplicates, no scroll-jank.
 */
export const RapidSwitch: Story = {
  args: {
    url: "/sample.pdf",
    blocks: RAPID_SWITCH_BLOCKS,
    rapidSwitchIntervalMs: 100,
  },
};

/**
 * Click a block — the highlight is shown for `highlightAutoFadeMs` (1000ms)
 * and then fades out over `highlightFadeDurationMs` (1000ms). At the end
 * the overlay is removed from the DOM, not just transparent. Click another
 * block: any in-flight fade for the previous highlight is cancelled.
 */
export const AutoFade: Story = {
  name: "AutoFade / Default 1s + 1s",
  args: {
    url: "/sample.pdf",
    blocks: MULTIPAGE_BLOCKS,
    highlightAutoFadeMs: 1000,
    highlightFadeDurationMs: 1000,
  },
};

/**
 * Same content, but with a long display (3s) and a fast 200ms fade. Useful
 * for inspecting the start-of-fade frame.
 */
export const AutoFadeLong: Story = {
  name: "AutoFade / Long display, fast fade",
  args: {
    url: "/sample.pdf",
    blocks: MULTIPAGE_BLOCKS,
    highlightAutoFadeMs: 3000,
    highlightFadeDurationMs: 200,
  },
};

/**
 * Fixed-pixel top offset: after scrollToRegion, the highlight lands
 * `highlightTopOffset` (here 120 px) below the viewport's top edge. Useful
 * when a host renders a sticky toolbar / tab bar above the viewer.
 *
 * Verify by clicking each block: the blue overlay should never touch the
 * top edge of the page; there should be ~120 px of breathing room above it.
 */
export const TopOffsetPixels: Story = {
  name: "TopOffset / 120px",
  args: {
    url: "/sample.pdf",
    blocks: MULTIPAGE_BLOCKS,
    highlightTopOffset: 120,
  },
};

/**
 * Ratio top offset: reserve 1/3 of the viewer's client height above the
 * highlight. Resize the storybook canvas — the offset re-computes on every
 * `scrollToRegion`, so the highlight stays ~1/3 of the way down regardless
 * of the container size.
 */
export const TopOffsetRatio: Story = {
  name: "TopOffset / Ratio 1/3",
  args: {
    url: "/sample.pdf",
    blocks: MULTIPAGE_BLOCKS,
    highlightTopOffsetRatio: 1 / 3,
  },
};

/**
 * Both fade + offset together — what the pageindex-chat shim configures by
 * default. Behaviour to confirm: highlight lands ~1/3 down, displays for 1 s,
 * then fades over 1 s.
 */
export const FadePlusOffset: Story = {
  name: "Fade + Offset (shim defaults)",
  args: {
    url: "/sample.pdf",
    blocks: MULTIPAGE_BLOCKS,
    highlightAutoFadeMs: 1000,
    highlightFadeDurationMs: 1000,
    highlightTopOffsetRatio: 1 / 3,
  },
};
