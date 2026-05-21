import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import { PdfViewer } from "../../src";
import { useMountEffect } from "../../src/hooks/use-mount-effect";

/**
 * Custom loading UI via `children`.
 *
 * When `children` is provided, `<PdfViewer />` renders that node in place of
 * the default `<PdfSkeleton />` while the document is in flight. The example
 * here shows a centred message + dotted spinner — consumers using a design
 * system would typically pipe their own `Skeleton` / `Spinner` here.
 *
 * The story uses the same delay trick as `Loading/Skeleton`: the inner
 * component schedules a one-shot URL flip on mount, and the parent re-keys
 * it whenever `delayMs` changes.
 */
function CustomLoadingInner({ delayMs }: { delayMs: number }) {
  const [url, setUrl] = useState<string | undefined>(undefined);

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

  return (
    <PdfViewer url={url}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          background: "linear-gradient(180deg, #fafafa 0%, #f0f0f0 100%)",
          color: "#374151",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 40,
            height: 40,
            border: "4px solid #e5e7eb",
            borderTopColor: "#2563eb",
            borderRadius: "50%",
            animation: "custom-skeleton-spin 0.9s linear infinite",
          }}
        />
        <div style={{ fontSize: 14, fontWeight: 500 }}>Loading your PDF…</div>
        <style>{`
          @keyframes custom-skeleton-spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    </PdfViewer>
  );
}

function CustomLoadingDemo({ delayMs }: { delayMs: number }) {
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
        <strong style={{ display: "block", marginBottom: 4 }}>
          P4 — custom loading UI via children
        </strong>
        <div style={{ fontSize: 13, color: "#374151" }}>
          Passing a node as <code>children</code> opts out of the default
          <code> &lt;PdfSkeleton /&gt;</code> and renders the consumer's loading UI instead.
        </div>
      </div>
      <div style={{ position: "relative" }}>
        <CustomLoadingInner key={delayMs} delayMs={delayMs} />
      </div>
    </div>
  );
}

const meta: Meta<typeof CustomLoadingDemo> = {
  title: "Loading/CustomSkeleton",
  component: CustomLoadingDemo,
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

type Story = StoryObj<typeof CustomLoadingDemo>;

export const Default: Story = {
  args: {
    delayMs: 2000,
  },
};
