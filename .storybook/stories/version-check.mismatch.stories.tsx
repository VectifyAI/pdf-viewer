import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";

import {
  checkPdfjsVersion,
  EXPECTED_PDFJS_VERSION_MAJOR,
  EXPECTED_PDFJS_VERSION_MIN_MINOR,
  PdfViewer,
} from "../../src";
// The one-shot reset hook is `@internal` for tests, but it is exactly the
// affordance we need to drive a deterministic warning demo here. Production
// code MUST NOT call this — Storybook is the only consumer.
import { _resetPdfjsVersionCheckForTests } from "../../src/lib/version";

interface CapturedWarn {
  message: string;
  level: "warn";
}

/**
 * Demonstrates the pdf.js version mismatch warning.
 *
 * The viewer's mount-time `checkPdfjsVersion()` call is one-shot. After it
 * runs, subsequent invocations are no-ops until the reset helper is called.
 * The buttons below let reviewers:
 *
 *   1. Reset the guard, then re-run the check with the **real** installed
 *      version (silent — pdfjs-dist 5.5+ matches).
 *   2. Reset the guard, then re-run with a synthetic older version
 *      ("4.0.0") to see the warning fire.
 *
 * A console-spy captures the `console.warn` text so reviewers can verify
 * without flipping to DevTools.
 */
function VersionCheckDemo() {
  const [captures, setCaptures] = useState<CapturedWarn[]>([]);

  function runCheck(injectedVersion?: string) {
    _resetPdfjsVersionCheckForTests();
    const real = console.warn;
    const local: CapturedWarn[] = [];
    console.warn = (...args: unknown[]) => {
      const first = args[0];
      const message = typeof first === "string" ? first : String(first);
      // Only capture *this package*'s warnings so unrelated React DevTools
      // warnings don't pollute the readout.
      if (message.includes("@pageindex/pdf-viewer")) {
        local.push({ level: "warn", message });
      }
      real.apply(console, args as []);
    };
    try {
      checkPdfjsVersion(injectedVersion);
    } finally {
      console.warn = real;
    }
    setCaptures(local);
  }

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
        }}
      >
        <strong style={{ display: "block", marginBottom: 8 }}>P4 — pdfjs-dist version check</strong>
        <div style={{ fontSize: 13, color: "#374151", marginBottom: 8 }}>
          Expected: pdfjs-dist <code>{EXPECTED_PDFJS_VERSION_MAJOR}.</code>
          <code>{EXPECTED_PDFJS_VERSION_MIN_MINOR}</code>+. The viewer below ran the check once at
          mount with the real installed version.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => runCheck(undefined)}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #10b981",
              background: "#fff",
              cursor: "pointer",
            }}
          >
            Re-run with real installed version
          </button>
          <button
            type="button"
            onClick={() => runCheck("4.0.0")}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #f87171",
              background: "#fff",
              cursor: "pointer",
            }}
          >
            Simulate mismatch (4.0.0)
          </button>
          <button
            type="button"
            onClick={() => runCheck("5.4.999")}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #f59e0b",
              background: "#fff",
              cursor: "pointer",
            }}
          >
            Simulate borderline mismatch (5.4.999)
          </button>
        </div>
        <div style={{ marginTop: 12, fontSize: 13 }}>
          {captures.length === 0 ? (
            <div style={{ color: "#6b7280" }}>No warnings captured.</div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 16, color: "#374151" }}>
              {captures.map((c, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: captures are append-only and identity-by-position is fine.
                <li key={i}>
                  <strong>{c.level}</strong>: {c.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div style={{ position: "relative", overflow: "hidden" }}>
        <PdfViewer url="/sample.pdf" />
      </div>
    </div>
  );
}

const meta: Meta<typeof VersionCheckDemo> = {
  title: "VersionCheck/Mismatch",
  component: VersionCheckDemo,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

type Story = StoryObj<typeof VersionCheckDemo>;

export const Default: Story = {};
