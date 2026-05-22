import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef } from "react";

import { PdfViewer, usePdfPage, usePdfRotation, usePdfZoom } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Headless/CustomToolbar",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Tiny in-component render counter. Bumps a ref every render and shows the
 * current value next to the field's label so we can watch which subscribers
 * rerender as `setPage` / `setZoom` / `setRotation` fire.
 *
 * The whole point of the granular hooks is that `setZoom` should ONLY bump
 * the zoom counter — not the page or rotation ones. Verify visually.
 */
function useRenderCount(): number {
  const ref = useRef(0);
  ref.current += 1;
  return ref.current;
}

function PageWidget() {
  const renders = useRenderCount();
  const { currentPage, totalPages, setPage } = usePdfPage();
  return (
    <Widget label={`Page · renders=${renders}`}>
      <button type="button" onClick={() => setPage(Math.max(1, currentPage - 1))}>
        ‹
      </button>
      <span>
        {currentPage} / {totalPages}
      </span>
      <button type="button" onClick={() => setPage(Math.min(totalPages, currentPage + 1))}>
        ›
      </button>
    </Widget>
  );
}

function ZoomWidget() {
  const renders = useRenderCount();
  const { zoom, setZoom } = usePdfZoom();
  return (
    <Widget label={`Zoom · renders=${renders}`}>
      <button type="button" onClick={() => setZoom(zoom * 0.9)}>
        −
      </button>
      <span>{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={() => setZoom(zoom * 1.1)}>
        +
      </button>
    </Widget>
  );
}

function RotationWidget() {
  const renders = useRenderCount();
  const { rotation, setRotation } = usePdfRotation();
  return (
    <Widget label={`Rotation · renders=${renders}`}>
      <button
        type="button"
        onClick={() => setRotation(((rotation + 90) % 360) as 0 | 90 | 180 | 270)}
      >
        ↻
      </button>
      <span>{rotation}°</span>
    </Widget>
  );
}

function Widget({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 10px",
        background: "rgb(15 23 42 / 0.85)",
        color: "white",
        borderRadius: 8,
        fontSize: 12,
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <span style={{ opacity: 0.75 }}>{label}</span>
      <div style={{ display: "flex", gap: 4, alignItems: "center" }}>{children}</div>
    </div>
  );
}

function FloatingToolbar() {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 16,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 2,
        display: "flex",
        gap: 8,
      }}
    >
      <PageWidget />
      <ZoomWidget />
      <RotationWidget />
    </div>
  );
}

/**
 * Click each widget's button in turn and watch the `renders=` counters:
 *  - clicking page +/- bumps only the page counter
 *  - clicking zoom +/- bumps only the zoom counter
 *  - clicking rotation bumps only the rotation counter
 *
 * That's the proof that the selector store actually isolates rerenders;
 * `usePdfContext`-based code would bump all three on every change.
 */
export const CustomToolbar: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <FloatingToolbar />
      </PdfViewer>
    </div>
  ),
};
