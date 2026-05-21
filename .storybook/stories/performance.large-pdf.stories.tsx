import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfViewer } from "../../src";
import { useMountEffect } from "../../src/hooks/use-mount-effect";

/**
 * Performance story — 1000-page PDF.
 *
 * **Setup**: the fixture is NOT committed; generate it once per checkout
 * with `corepack pnpm gen:large-pdf && cp test/fixtures/large.pdf
 * .storybook/public/large.pdf`. The story below loads from `/large.pdf`,
 * which Storybook serves out of `.storybook/public/`.
 *
 * **What to look for**:
 *   - Initial load completes in under ~3 seconds on an M-series Mac.
 *   - Scrolling is smooth (≥50 FPS) once the viewer is mounted.
 *   - DOM `.page` count stays well below total pages — proves pdf.js's
 *     virtualization is keeping the working set small. The HUD ticks
 *     `.page` element count every ~500ms so reviewers do not have to crack
 *     open DevTools.
 */
function LargePdfDemo({ url }: { url: string }) {
  const [stats, setStats] = useState<{ pageCount: number; total: number }>({
    pageCount: 0,
    total: 0,
  });
  const [loadDurationMs, setLoadDurationMs] = useState<number | null>(null);
  const [startedAt] = useState(() => performance.now());

  // Sample the live `.page` element count at a fixed interval to surface the
  // virtualization buffer size. We do NOT mirror this into state on every
  // tick — we only `setStats` when the count actually changes, so React's
  // commit cost is bounded even if the sampler runs for a long story.
  useMountEffect(() => {
    let mounted = true;
    const handle = window.setInterval(() => {
      if (!mounted) {
        return;
      }
      const live = document.querySelectorAll(".pdfv-container .pdfViewer .page").length;
      setStats((prev) => (prev.pageCount === live ? prev : { ...prev, pageCount: live }));
    }, 500);
    return () => {
      mounted = false;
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
        <strong>P4 — performance / large PDF</strong>
        <span>
          totalPages: <strong>{stats.total || "—"}</strong>
        </span>
        <span>
          live <code>.page</code> in DOM: <strong>{stats.pageCount}</strong>
        </span>
        <span>
          load time:{" "}
          <strong>{loadDurationMs == null ? "…" : `${loadDurationMs.toFixed(0)} ms`}</strong>
        </span>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "#6b7280" }}>
          Generate the fixture: <code>corepack pnpm gen:large-pdf</code>, then copy to
          <code> .storybook/public/large.pdf</code>.
        </span>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer
          url={url}
          onLoadSuccess={(numPages) => {
            setLoadDurationMs(performance.now() - startedAt);
            setStats((prev) => ({ ...prev, total: numPages }));
          }}
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof LargePdfDemo> = {
  title: "Performance/LargePdf",
  component: LargePdfDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof LargePdfDemo>;

export const Default: Story = {
  args: {
    url: "/large.pdf",
  },
};
