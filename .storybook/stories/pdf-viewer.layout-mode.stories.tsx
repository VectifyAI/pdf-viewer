import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer, type ScrollMode, type SpreadMode, usePdfLayout } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/Headless/usePdfLayout",
  component: PdfViewer,
  parameters: { layout: "fullscreen" },
  args: {
    url: "/sample.pdf",
    defaultZoomMode: "page-width",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

const SCROLL_MODES: ScrollMode[] = ["vertical", "horizontal", "wrapped", "page"];
const SPREAD_MODES: SpreadMode[] = ["none", "odd", "even"];

// usePdfLayout reads from / writes to the same store pdf.js's eventBus is
// pushing into, so toggling these radio groups dispatches the underlying
// `scrollMode` / `spreadMode` setters and the buttons reflect the live
// state if anything else changes them.
function LayoutToolbar() {
  const { scrollMode, spreadMode, setScrollMode, setSpreadMode } = usePdfLayout();
  return (
    <div
      style={{
        position: "absolute",
        top: 8,
        left: 8,
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        font: "12px/1.4 system-ui",
        background: "rgba(255,255,255,0.95)",
        border: "1px solid #e4e4e7",
        padding: "8px 10px",
        borderRadius: 6,
        boxShadow: "0 4px 16px rgba(0,0,0,0.08)",
      }}
    >
      <fieldset style={{ border: 0, padding: 0, display: "flex", gap: 8 }}>
        <legend style={{ fontWeight: 600, padding: 0, marginRight: 6 }}>scroll</legend>
        {SCROLL_MODES.map((m) => (
          <label key={m} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
            <input
              type="radio"
              name="scroll"
              checked={scrollMode === m}
              onChange={() => setScrollMode(m)}
            />
            {m}
          </label>
        ))}
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, display: "flex", gap: 8 }}>
        <legend style={{ fontWeight: 600, padding: 0, marginRight: 6 }}>spread</legend>
        {SPREAD_MODES.map((m) => (
          <label key={m} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
            <input
              type="radio"
              name="spread"
              checked={spreadMode === m}
              onChange={() => setSpreadMode(m)}
            />
            {m}
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export const InteractiveToggle: Story = {
  name: "Interactive toggle",
  render: (args) => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer {...args}>
        <LayoutToolbar />
      </PdfViewer>
    </div>
  ),
};
