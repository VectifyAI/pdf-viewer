import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";

import { PdfViewer, type PdfViewerHandle } from "../../src";
import { useMountEffect } from "../../src/hooks/use-mount-effect";

/**
 * Performance story — rapid programmatic scroll.
 *
 * Drives `ref.goToPage` at ~33 Hz to simulate aggressive scroll-sync. The
 * test is a) the viewer can keep up without dropping frames and b) the DOM
 * `.page` count stays bounded by pdf.js's LRU buffer (proves virtualization
 * is engaged even under continuous churn).
 *
 * Pause the demo with the toolbar button before reading the readout —
 * otherwise the page counter ticks too fast to read.
 */
function RapidScrollInner({ url, intervalMs }: { url: string; intervalMs: number }) {
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(running);
  runningRef.current = running;

  const [hudPage, setHudPage] = useState(1);
  const [domPageCount, setDomPageCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  // Continuous driver: when `running` flips on, advance one page per tick.
  // Implemented as a single mount-time interval that reads `runningRef`
  // each tick — no per-state effect, no dependency array.
  useMountEffect(() => {
    let direction: 1 | -1 = 1;
    const handle = window.setInterval(() => {
      if (!runningRef.current) {
        return;
      }
      const total = viewerRef.current?.getTotalPages() ?? 0;
      if (total <= 0) {
        return;
      }
      const next = (viewerRef.current?.getCurrentPage() ?? 1) + direction;
      if (next <= 1) {
        direction = 1;
      } else if (next >= total) {
        direction = -1;
      }
      viewerRef.current?.goToPage(Math.min(total, Math.max(1, next)));
      setHudPage(viewerRef.current?.getCurrentPage() ?? 1);
      setDomPageCount(document.querySelectorAll(".pdfv-container .pdfViewer .page").length);
    }, intervalMs);
    return () => {
      window.clearInterval(handle);
    };
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "grid",
        gridTemplateRows: "auto 1fr",
        gap: 12,
        padding: 16,
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          padding: 12,
          border: "1px solid #d1d5db",
          borderRadius: 8,
          background: "#fafafa",
          display: "flex",
          gap: 16,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <strong>P4 — performance / rapid scroll</strong>
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          style={{
            padding: "4px 10px",
            borderRadius: 6,
            border: "1px solid #3b82f6",
            background: running ? "#dbeafe" : "#fff",
            cursor: "pointer",
          }}
        >
          {running ? "Pause" : "Start"}
        </button>
        <span>
          current page: <strong>{hudPage}</strong>
        </span>
        <span>
          total pages: <strong>{totalPages || "—"}</strong>
        </span>
        <span>
          live <code>.page</code> in DOM: <strong>{domPageCount}</strong>
        </span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}>
          Virtualization holds the DOM page count well below the total even under continuous
          goToPage churn.
        </span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer ref={viewerRef} url={url} onTotalPagesChange={setTotalPages} />
      </div>
    </div>
  );
}

const meta: Meta<typeof RapidScrollInner> = {
  title: "Performance/RapidScroll",
  component: RapidScrollInner,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    intervalMs: {
      control: { type: "number", min: 16, max: 500, step: 8 },
      description: "Milliseconds between successive goToPage calls.",
    },
  },
};

export default meta;

type Story = StoryObj<typeof RapidScrollInner>;

export const LargePdf: Story = {
  args: {
    url: "/large.pdf",
    intervalMs: 30,
  },
};

export const SmallPdf: Story = {
  args: {
    url: "/sample.pdf",
    intervalMs: 80,
  },
};
