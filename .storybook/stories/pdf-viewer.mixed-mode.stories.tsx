import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, useState } from "react";

import { PdfViewer, type PdfViewerHandle } from "../../src";

/**
 * Mixed mode: `currentPage` is controlled by the parent AND `ref.goToPage` is
 * used. This is supported but warned about in development — the first
 * imperative call logs exactly one warning, after which the viewer simply
 * does the right thing as long as the parent forwards `onPageChange` back
 * into its state.
 *
 * Verify in the browser console: scrolling and clicking the buttons should
 * produce exactly one yellow warning ("ref.goToPage was called while
 * currentPage is controlled"), and no death-spiral of repeated page numbers
 * in the history.
 */
function MixedDemo({ url }: { url: string }) {
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<number[]>([]);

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
          border: "1px solid #f3d34f",
          borderRadius: 8,
          background: "#fffbeb",
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <strong style={{ marginRight: 8 }}>mixed: currentPage + ref.goToPage</strong>
        <button type="button" onClick={() => viewerRef.current?.goToPage(1)}>
          goToPage(1)
        </button>
        <button type="button" onClick={() => viewerRef.current?.goToPage(2)}>
          goToPage(2)
        </button>
        <button type="button" onClick={() => viewerRef.current?.goToPage(3)}>
          goToPage(3)
        </button>
        <span>
          parent state page = <strong>{page}</strong>
        </span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}>
          history: [{history.slice(-20).join(", ")}]
        </span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer
          ref={viewerRef}
          url={url}
          currentPage={page}
          onPageChange={(p) => {
            setPage(p);
            setHistory((h) => [...h, p]);
          }}
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof MixedDemo> = {
  title: "PageControl/Mixed",
  component: MixedDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof MixedDemo>;

export const ControlledPlusImperative: Story = {
  args: {
    url: "/sample.pdf",
  },
};
