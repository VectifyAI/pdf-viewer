import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfViewer } from "../../src";

/**
 * Death-spiral regression demo.
 *
 * The "self-referential" pattern that almost always breaks naive controlled
 * implementations:
 *
 *   const [page, setPage] = useState(1);
 *   <PdfViewer currentPage={page} onPageChange={setPage} />
 *
 * In a buggy implementation, when the user scrolls:
 *   1. viewer dispatches pagechanging(N)
 *   2. onPageChange(N) → setPage(N)
 *   3. re-render with currentPage=N
 *   4. effect commands viewer.currentPageNumber = N
 *   5. viewer re-dispatches pagechanging(N)
 *   6. GOTO 2
 *
 * With `lastDispatched` suppression the chain stops at step 3: the effect
 * sees `currentPage === lastDispatched` and short-circuits.
 *
 * The on-screen counter ticks once per `onPageChange` call. Scroll the PDF
 * normally — the counter should advance smoothly, not chase its own tail.
 */
function NoInfiniteLoopDemo({ url }: { url: string }) {
  const [page, setPage] = useState(1);
  const [callCount, setCallCount] = useState(0);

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
          gap: 16,
          alignItems: "center",
        }}
      >
        <span>
          page = <strong>{page}</strong>
        </span>
        <span>
          onPageChange call count = <strong>{callCount}</strong>
        </span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}>
          self-referential controlled pattern; counter must be quiet at rest
        </span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer
          url={url}
          currentPage={page}
          onPageChange={(p) => {
            setPage(p);
            setCallCount((c) => c + 1);
          }}
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof NoInfiniteLoopDemo> = {
  title: "PageControl/NoInfiniteLoop",
  component: NoInfiniteLoopDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof NoInfiniteLoopDemo>;

export const SelfReferential: Story = {
  args: {
    url: "/sample.pdf",
  },
};
