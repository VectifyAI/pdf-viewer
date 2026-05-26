import type { Meta, StoryObj } from "@storybook/react-vite";
import { type CSSProperties, useCallback, useRef, useState } from "react";

import { PdfViewer, usePdfZoom, type ZoomMode } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "Composition/ResizeAndZoomMode",
  component: PdfViewer,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

/**
 * Resize handle on the right edge of the viewer panel. Drag horizontally
 * to change the container width — the viewer's ResizeObserver should
 * keep the PDF visually proportionate.
 */
function ResizableContainer({
  children,
  initialWidth = 800,
  minWidth = 240,
  maxWidth = 1400,
}: {
  children: React.ReactNode;
  initialWidth?: number;
  minWidth?: number;
  maxWidth?: number;
}) {
  const [width, setWidth] = useState(initialWidth);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = { startX: e.clientX, startWidth: width };
    },
    [width],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragRef.current) return;
      const delta = e.clientX - dragRef.current.startX;
      const next = Math.max(minWidth, Math.min(maxWidth, dragRef.current.startWidth + delta));
      setWidth(next);
    },
    [minWidth, maxWidth],
  );

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    dragRef.current = null;
  }, []);

  return (
    <div
      style={{
        position: "relative",
        height: "100%",
        width,
        background: "#fff",
        boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
      }}
    >
      <div style={{ position: "absolute", inset: 0 }}>{children}</div>
      {/* Drag handle. No ARIA role — this is a demo, not a production widget. */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{
          position: "absolute",
          top: 0,
          right: -4,
          bottom: 0,
          width: 8,
          cursor: "col-resize",
          touchAction: "none",
          background: "transparent",
          zIndex: 10,
        }}
      />
      <WidthBadge width={width} />
    </div>
  );
}

function WidthBadge({ width }: { width: number }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 8,
        left: 8,
        zIndex: 11,
        padding: "4px 8px",
        borderRadius: 6,
        background: "rgb(15 23 42 / 0.8)",
        color: "white",
        fontSize: 11,
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontVariantNumeric: "tabular-nums",
        pointerEvents: "none",
      }}
    >
      width: {Math.round(width)}px
    </div>
  );
}

/**
 * Compact toolbar exercising both setZoom (numeric, → `"custom"`) and
 * setZoomMode (named, → `"auto"` / `"page-width"` / …). The label reflects
 * the current `zoomMode` so reviewers can see the live state.
 */
function ZoomBar() {
  const { zoom, zoomMode, setZoom, setZoomMode } = usePdfZoom();

  const label = zoomMode === "custom" ? `${Math.round(zoom * 100)}%` : MODE_LABEL[zoomMode];

  return (
    <div style={barStyle}>
      <button type="button" style={btnStyle} onClick={() => setZoom(zoom * 0.9)}>
        −
      </button>
      <button
        type="button"
        style={{ ...btnStyle, minWidth: 72 }}
        onClick={() => setZoomMode("auto")}
        title="Reset to auto fit"
      >
        {label}
      </button>
      <button type="button" style={btnStyle} onClick={() => setZoom(zoom * 1.1)}>
        +
      </button>
      <div
        style={{ width: 1, height: 18, background: "rgb(255 255 255 / 0.2)", margin: "0 4px" }}
      />
      <button
        type="button"
        style={modeBtn(zoomMode === "auto")}
        onClick={() => setZoomMode("auto")}
      >
        Auto
      </button>
      <button
        type="button"
        style={modeBtn(zoomMode === "page-width")}
        onClick={() => setZoomMode("page-width")}
      >
        Width
      </button>
      <button
        type="button"
        style={modeBtn(zoomMode === "page-fit")}
        onClick={() => setZoomMode("page-fit")}
      >
        Fit
      </button>
      <button
        type="button"
        style={modeBtn(zoomMode === "page-actual")}
        onClick={() => setZoomMode("page-actual")}
      >
        100%
      </button>
    </div>
  );
}

const MODE_LABEL: Record<Exclude<ZoomMode, "custom">, string> = {
  auto: "Auto",
  "page-width": "Width",
  "page-fit": "Fit",
  "page-actual": "100%",
};

const barStyle: CSSProperties = {
  position: "absolute",
  bottom: 12,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 12,
  display: "flex",
  alignItems: "center",
  gap: 4,
  padding: "4px 8px",
  background: "rgb(15 23 42 / 0.88)",
  color: "white",
  borderRadius: 8,
  fontSize: 12,
  fontFamily: "system-ui, -apple-system, sans-serif",
  fontVariantNumeric: "tabular-nums",
};

const btnStyle: CSSProperties = {
  background: "transparent",
  border: "none",
  color: "inherit",
  cursor: "pointer",
  padding: "4px 8px",
  borderRadius: 4,
  fontSize: 12,
};

function modeBtn(active: boolean): CSSProperties {
  return {
    ...btnStyle,
    background: active ? "rgb(59 130 246)" : "transparent",
    color: active ? "white" : "rgb(203 213 225)",
  };
}

/**
 * Drag the right edge of the panel to verify the PDF stays sized to its
 * container — both before and after toggling zoom modes. Then click +/− a
 * couple of times (enters `custom` mode) and resize again: scale should
 * scale proportionally instead of overflowing.
 */
export const Draggable: Story = {
  args: {
    url: "/sample.pdf",
    // Side-panel-style consumers usually want the page to actually fill
    // the panel; "auto" caps scale at 1.25 so a portrait page in a wide
    // container would otherwise look small.
    defaultZoomMode: "page-width",
  },
  render: (args) => (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "stretch",
        background: "#e5e7eb",
        padding: 24,
        gap: 16,
      }}
    >
      <ResizableContainer initialWidth={800}>
        <PdfViewer {...args}>
          <ZoomBar />
        </PdfViewer>
      </ResizableContainer>
      <div
        style={{
          flex: 1,
          padding: 16,
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: 13,
          color: "#374151",
          lineHeight: 1.5,
        }}
      >
        <strong>Drag the right edge of the panel</strong> to resize the viewer.
        <ul style={{ marginTop: 8 }}>
          <li>
            In <code>Auto</code> mode the PDF should reflow to fill the new width.
          </li>
          <li>
            Click <code>+</code>/<code>−</code> to enter <code>custom</code> mode, then resize again
            — scale should change proportionally, no horizontal scrollbar.
          </li>
          <li>
            Click any of <code>Auto</code> / <code>Width</code> / <code>Fit</code> /{" "}
            <code>100%</code> to switch back to a named mode.
          </li>
        </ul>
      </div>
    </div>
  ),
};
