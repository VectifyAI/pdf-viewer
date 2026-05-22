import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef } from "react";

import { type BBox, PdfViewer, type PdfViewerHandle } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Headless/CustomHighlight",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

const SAMPLE_BBOX: BBox = [80, 120, 920, 240];

/**
 * Demonstrates the `renderHighlight` render-prop. Instead of the default
 * solid-tinted rectangle, the consumer paints a dashed callout with a small
 * page-number badge in the corner — entirely consumer-styled.
 *
 * The render-prop receives pre-computed pixel-positioned `rect` so the
 * consumer never has to deal with PDF user-space or scale factors. Pass
 * `null` from the render-prop to suppress the visual entirely.
 */
export const CustomHighlight: Story = {
  args: {
    url: "/sample.pdf",
    highlightAutoFadeMs: 0,
  },
  render: (args) => {
    return <Shell {...args} />;
  },
};

function Shell(args: { url: string; highlightAutoFadeMs?: number }) {
  const ref = useRef<PdfViewerHandle>(null);
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer
        ref={ref}
        url={args.url}
        renderHighlight={({ rect, page, fading, fadeDurationMs }) => (
          <div
            style={{
              position: "absolute",
              left: rect.left - 6,
              top: rect.top - 6,
              width: rect.width + 12,
              height: rect.height + 12,
              border: "2px dashed #f97316",
              borderRadius: 6,
              boxShadow: "0 0 0 4px rgb(249 115 22 / 0.15)",
              backgroundColor: "rgb(254 215 170 / 0.25)",
              opacity: fading ? 0 : 1,
              transition: `opacity ${fadeDurationMs}ms ease-out`,
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                position: "absolute",
                top: -10,
                right: -10,
                padding: "2px 6px",
                background: "#f97316",
                color: "white",
                fontSize: 11,
                borderRadius: 4,
                fontFamily: "system-ui, -apple-system, sans-serif",
              }}
            >
              p.{page}
            </span>
          </div>
        )}
      >
        <button
          type="button"
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            zIndex: 2,
            padding: "8px 14px",
            background: "#f97316",
            color: "white",
            border: 0,
            borderRadius: 6,
            cursor: "pointer",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}
          onClick={() => ref.current?.scrollToRegion(1, SAMPLE_BBOX)}
        >
          Highlight p.1
        </button>
      </PdfViewer>
    </div>
  );
}
