import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, usePdfDocument, usePdfPage, usePdfRotation, usePdfZoom } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Composition/WithCustomLayout",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Sidebar composed from the granular hooks — `usePdfPage`, `usePdfZoom`,
 * `usePdfRotation`, `usePdfDocument`. Each row only subscribes to the
 * field it displays, so an isolated `setZoom` only rerenders the zoom row
 * (verify in React DevTools' "Highlight updates" mode).
 */
function PageRow() {
  const { currentPage, totalPages, setPage } = usePdfPage();
  return (
    <Row label="Page">
      <button
        type="button"
        onClick={() => setPage(Math.max(1, currentPage - 1))}
        disabled={currentPage <= 1}
      >
        ‹
      </button>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>
        {currentPage} / {totalPages}
      </span>
      <button
        type="button"
        onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
        disabled={currentPage >= totalPages}
      >
        ›
      </button>
    </Row>
  );
}

function ZoomRow() {
  const { zoom, setZoom } = usePdfZoom();
  return (
    <Row label="Zoom">
      <button type="button" onClick={() => setZoom(zoom * 0.9)}>
        −
      </button>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={() => setZoom(zoom * 1.1)}>
        +
      </button>
    </Row>
  );
}

function RotationRow() {
  const { rotation, setRotation } = usePdfRotation();
  return (
    <Row label="Rotation">
      <button
        type="button"
        onClick={() => setRotation(((rotation + 90) % 360) as 0 | 90 | 180 | 270)}
      >
        ↻
      </button>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{rotation}°</span>
    </Row>
  );
}

function StatusRow() {
  const { isLoading } = usePdfDocument();
  return <Row label="Status">{isLoading ? "Loading…" : "Ready"}</Row>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        fontSize: 13,
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <span style={{ width: 70, color: "#6b7280" }}>{label}</span>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>{children}</div>
    </div>
  );
}

function Sidebar() {
  return (
    <aside
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        bottom: 0,
        width: 240,
        padding: 16,
        background: "rgb(248 250 252 / 0.95)",
        borderRight: "1px solid #e5e7eb",
        color: "#1f2937",
        zIndex: 1,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Document</h2>
      <PageRow />
      <ZoomRow />
      <RotationRow />
      <StatusRow />
    </aside>
  );
}

/**
 * Sidebar + viewer composition. Sidebar lives entirely in the consumer's
 * tree and reads from the headless hooks — no special slot, no plugin
 * registration. Demonstrates that the context (now backed by a selector
 * store) is the only contract for headless UIs.
 */
export const WithCustomLayout: Story = {
  args: {
    url: "/sample.pdf",
  },
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <Sidebar />
      </PdfViewer>
    </div>
  ),
};
