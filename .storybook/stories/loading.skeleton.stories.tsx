import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfViewer } from "../../src";
import { useMountEffect } from "../../src/hooks/use-mount-effect";

/**
 * Default loading skeleton.
 *
 * The story emulates a slow document load by delaying the `url` prop. While
 * `url` is `undefined` the viewer renders an empty container; once `url`
 * flips we trigger the real load, which means the user sees the default
 * `<PdfSkeleton />` until pdf.js finishes downloading and parsing.
 *
 * On a fast local server `/sample.pdf` resolves in well under 100ms, so the
 * 100ms `useDelayedMount` guard would normally hide the skeleton entirely.
 * We pad the load by waiting ~1.5s before flipping `url` — that interval
 * shows both halves of the skeleton lifecycle: the initial 100ms guard
 * (skeleton DOM mounted, content not yet painted), followed by the shimmer
 * animation, followed by the canvas takeover.
 *
 * `delayMs` is read once on mount via {@link useMountEffect}; changing the
 * control re-keys the inner component to force a clean remount (Rule 5 from
 * the `no-useeffect` policy). This keeps the side-effect-free derivation
 * model intact — no dependency array choreography.
 */
function SlowLoadingInner({ delayMs }: { delayMs: number }) {
  const [url, setUrl] = useState<string | undefined>(undefined);

  // One-shot external timer: legitimate `useMountEffect` use case. The
  // cleanup clears the pending timeout if the parent remounts us (via the
  // key change below) before the delay elapses.
  useMountEffect(() => {
    if (delayMs <= 0) {
      setUrl("/sample.pdf");
      return;
    }
    const handle = setTimeout(() => {
      setUrl("/sample.pdf");
    }, delayMs);
    return () => {
      clearTimeout(handle);
    };
  });

  return <PdfViewer url={url} />;
}

function SlowLoadingDemo({ delayMs }: { delayMs: number }) {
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
        }}
      >
        <strong style={{ display: "block", marginBottom: 4 }}>P4 — loading skeleton</strong>
        <div style={{ fontSize: 13, color: "#374151" }}>
          The viewer below shows the default <code>&lt;PdfSkeleton /&gt;</code> while loading is in
          progress. The story holds back the URL for {delayMs}ms so the skeleton has time to appear
          (delay-mount guard is 100ms by default).
        </div>
      </div>
      <div style={{ position: "relative" }}>
        {/* Re-key on delayMs so the inner component remounts cleanly when the
            control changes — Rule 5 from the no-useeffect policy. The mount
            effect inside runs once per delay setting, no deps array juggling. */}
        <SlowLoadingInner key={delayMs} delayMs={delayMs} />
      </div>
    </div>
  );
}

const meta: Meta<typeof SlowLoadingDemo> = {
  title: "Loading/Skeleton",
  component: SlowLoadingDemo,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    delayMs: {
      control: { type: "number", min: 0, max: 5000, step: 100 },
      description: "Milliseconds to delay the URL before letting the viewer load.",
    },
  },
};

export default meta;

type Story = StoryObj<typeof SlowLoadingDemo>;

export const Default: Story = {
  args: {
    delayMs: 1500,
  },
};
