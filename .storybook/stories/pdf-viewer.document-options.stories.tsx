import type { Meta, StoryObj } from "@storybook/react-vite";

import { PdfViewer } from "../../src";

const meta: Meta<typeof PdfViewer> = {
  title: "PdfViewer/DocumentOptions",
  component: PdfViewer,
  parameters: { layout: "fullscreen" },
};

export default meta;

type Story = StoryObj<typeof PdfViewer>;

// Demonstrates the wire-up. cMaps/standard fonts aren't shipped with the
// storybook static dir by default — copy them from `pdfjs-dist/cmaps` and
// `pdfjs-dist/standard_fonts` into `.storybook/public/` if you need to see
// CJK glyphs render correctly.
export const CjkFontConfig: Story = {
  name: "CJK font config (cMapUrl + standardFontDataUrl)",
  render: () => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer
        url="/sample.pdf"
        documentOptions={{
          cMapUrl: "/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "/standard_fonts/",
        }}
      />
    </div>
  ),
};

// Auth-headers + cookies for protected sources. The mock url 404s on the
// fixture server; check Network tab to confirm the request goes out with
// the custom headers.
export const AuthenticatedFetch: Story = {
  name: "Authenticated fetch (httpHeaders + withCredentials)",
  render: () => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer
        url="/sample.pdf"
        documentOptions={{
          httpHeaders: {
            Authorization: "Bearer <token>",
            "X-Tenant": "demo",
          },
          withCredentials: true,
        }}
      />
    </div>
  ),
};

// Password gating. Provide a wrong password to see `onLoadError` fire with
// `PdfDecodeError`; correct password decrypts inline.
export const PasswordProtected: Story = {
  name: "Password-protected PDF",
  render: () => (
    <div style={{ position: "absolute", inset: 0 }}>
      <PdfViewer
        url="/sample.pdf"
        documentOptions={{
          password: "correct-horse-battery-staple",
        }}
      />
    </div>
  ),
};
