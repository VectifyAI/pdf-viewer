import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";

import { PdfViewer, type PdfViewerHandle } from "../../src";

/**
 * Imperative mode: the parent keeps no `currentPage` state at all. Page
 * navigation happens through `ref.goToPage(N)` and is read back through
 * `ref.getCurrentPage()` / `ref.getTotalPages()` on demand.
 *
 * The three buttons exercise the API contract:
 *   - `goToPage(1)` — first page
 *   - `goToPage(end)` — last page, read via `getTotalPages()`
 *   - "read current" — round-trips `getCurrentPage()` into a status line
 */
function ImperativeDemo({ url }: { url: string }) {
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [readout, setReadout] = useState<string>("(viewer not ready)");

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
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          background: "#fafafa",
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <button type="button" onClick={() => viewerRef.current?.goToPage(1)}>
          goToPage(1)
        </button>
        <button
          type="button"
          onClick={() => {
            const total = viewerRef.current?.getTotalPages() ?? 0;
            if (total > 0) viewerRef.current?.goToPage(total);
          }}
        >
          goToPage(end)
        </button>
        <button
          type="button"
          onClick={() => {
            const cur = viewerRef.current?.getCurrentPage() ?? 0;
            const total = viewerRef.current?.getTotalPages() ?? 0;
            setReadout(`current=${cur}, total=${total}`);
          }}
        >
          read getCurrentPage / getTotalPages
        </button>
        <span style={{ marginLeft: "auto", fontSize: 13, color: "#374151" }}>{readout}</span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer ref={viewerRef} url={url} />
      </div>
    </div>
  );
}

const meta: Meta<typeof ImperativeDemo> = {
  title: "PageControl/Imperative",
  component: ImperativeDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof ImperativeDemo>;

export const RefHandle: Story = {
  args: {
    url: "/sample.pdf",
  },
};
