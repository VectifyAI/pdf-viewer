import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfViewer } from "../../src";

/**
 * Controlled mode: the parent owns `currentPage`. The viewer renders to that
 * page; user scrolls and explicit jumps both flow through `onPageChange`,
 * which the parent should funnel back into its state setter.
 *
 * The history panel records every `onPageChange` call so reviewers can verify
 * the suppression logic — scrolling rapidly should produce a clean sequence
 * of unique page numbers, not a burst of the same value.
 */
function ControlledDemo({ url, totalGuess = 3 }: { url: string; totalGuess?: number }) {
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(totalGuess);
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
          border: "1px solid #e5e7eb",
          borderRadius: 8,
          background: "#fafafa",
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page <= 1}
        >
          ← prev
        </button>
        <button
          type="button"
          onClick={() => setPage((p) => Math.min(total, p + 1))}
          disabled={page >= total}
        >
          next →
        </button>
        <span>
          page <strong>{page}</strong> / {total}
        </span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}>
          onPageChange history: [{history.slice(-15).join(", ")}]
        </span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer
          url={url}
          currentPage={page}
          onPageChange={(p) => {
            setPage(p);
            setHistory((h) => [...h, p]);
          }}
          onTotalPagesChange={setTotal}
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof ControlledDemo> = {
  title: "PageControl/Controlled",
  component: ControlledDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof ControlledDemo>;

export const PrevNext: Story = {
  args: {
    url: "/sample.pdf",
  },
};
