# @pageindex/pdf-viewer

React PDF viewer built on pdf.js 5.x with block-level highlighting and virtualized rendering.

- Three-mode page control: uncontrolled, controlled, or imperative
- Block-level `BBox` highlights with rotation- and zoom-stable overlays
- Composable subcomponents (`PdfViewer.Toolbar`, `PdfViewer.PageIndicator`, `PdfViewer.ZoomControls`, `PdfViewer.RotationControl`, `PdfViewer.Skeleton`) that share a single `usePdfContext()` source of truth
- Themable via CSS variables (no Tailwind required at runtime)
- ESM-only, React 18 and 19 compatible

## Installation

```bash
pnpm add @pageindex/pdf-viewer pdfjs-dist
```

`react`, `react-dom`, and `pdfjs-dist` are declared as peer dependencies. Bring your own versions:

```jsonc
"peerDependencies": {
  "react":      "^18.0.0 || ^19.0.0",
  "react-dom":  "^18.0.0 || ^19.0.0",
  "pdfjs-dist": "^5.5.0"
}
```

## Quick Start

```tsx
import { PdfViewer, configurePdfWorker } from "@pageindex/pdf-viewer";
import "pdfjs-dist/web/pdf_viewer.css";

// Configure once at app startup, BEFORE any <PdfViewer /> mounts.
configurePdfWorker("/static/pdfjs/pdf.worker.min.mjs");

export function Example() {
  return (
    <div style={{ position: "relative", width: 800, height: 600 }}>
      <PdfViewer url="/sample.pdf">
        <PdfViewer.Toolbar position="bottom" />
      </PdfViewer>
    </div>
  );
}
```

`<PdfViewer />` requires a positioned parent (pdf.js's `PDFViewer` class asserts that its container has `position: absolute; inset: 0`, which this package's `.pdfv-container` class sets automatically — the parent just needs a fixed or flex-sized box).

Importing `"@pageindex/pdf-viewer"` automatically pulls in the viewer's own CSS (`src/styles.css`) via the `sideEffects: ["*.css"]` declaration. You still need to import pdf.js's `web/pdf_viewer.css` once at app root so the bundler can resolve its relative `url(./images/...)` assets (this is a pdf.js packaging quirk — bundlers cannot follow `url()` across `@import` boundaries).

## Worker Configuration

pdf.js executes the heavy parsing work in a Web Worker. The worker script (`pdf.worker.min.mjs`) is **not** bundled with this package — you must serve it from your app and point `configurePdfWorker` at the served URL.

The recommended pattern is a `postinstall` script that copies the worker (plus CMaps and standard fonts) into your app's static directory:

```js
// scripts/copy-pdfjs-assets.mjs
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pdfjsRoot = dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")));
const dest = "public/static/pdfjs";

mkdirSync(dest, { recursive: true });
cpSync(join(pdfjsRoot, "build/pdf.worker.min.mjs"), join(dest, "pdf.worker.min.mjs"));
cpSync(join(pdfjsRoot, "cmaps"), join(dest, "cmaps"), { recursive: true });
cpSync(join(pdfjsRoot, "standard_fonts"), join(dest, "standard_fonts"), { recursive: true });
```

Wire it into `package.json`:

```jsonc
{
  "scripts": {
    "postinstall": "node scripts/copy-pdfjs-assets.mjs"
  }
}
```

Then at app startup:

```ts
import { configurePdfWorker } from "@pageindex/pdf-viewer";

configurePdfWorker("/static/pdfjs/pdf.worker.min.mjs");
```

`configurePdfWorker` is idempotent — repeated calls with the same URL are no-ops; calls with a different URL re-point pdf.js to the new worker.

## API Reference

### `<PdfViewer />`

```ts
import type { PdfViewerProps, PdfViewerHandle, BBox } from "@pageindex/pdf-viewer";
```

| Prop                    | Type                                    | Default | Description                                                                                                  |
| ----------------------- | --------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------ |
| `url`                   | `string \| undefined`                   | —       | PDF source URL. When `undefined`, the viewer renders an empty container.                                     |
| `className`             | `string`                                | —       | Extra class on the outermost container.                                                                      |
| `defaultPage`           | `number`                                | `1`     | Initial 1-based page on mount (uncontrolled). Mutually exclusive with `currentPage`.                         |
| `currentPage`           | `number`                                | —       | Controlled 1-based page. Use for scroll-sync scenarios. Internally bridged to the imperative API.            |
| `renderTextLayer`       | `boolean`                               | `true`  | Render the selectable text layer above each page.                                                            |
| `renderAnnotationLayer` | `boolean`                               | `false` | Render the annotation layer (links, forms).                                                                  |
| `onPageChange`          | `(page: number) => void`                | —       | Fired on user scroll or controlled page change.                                                              |
| `onTotalPagesChange`    | `(total: number) => void`               | —       | Fired once per loaded document.                                                                              |
| `onScroll`              | `(offset: number) => void`              | —       | Native scroll callback with `scrollTop`. Fires at native rate — keep handlers cheap.                         |
| `onLoadSuccess`         | `(numPages: number) => void`            | —       | Fired once the document finishes loading.                                                                    |
| `onLoadError`           | `(error: Error) => void`                | —       | Fired on download/decode/CORS failure. See [Error classification](#error-classification).                    |
| `ref`                   | `Ref<PdfViewerHandle>`                  | —       | React 19 ref-as-prop. Forwards to the imperative handle.                                                     |
| `children`              | `ReactNode`                             | —       | Slot for subcomponents and custom loading UI. Before the document loads, `children` overrides the skeleton.  |

### `PdfViewerHandle`

```ts
interface PdfViewerHandle {
  goToPage: (page: number) => void;
  getCurrentPage: () => number;
  getTotalPages: () => number;
  scrollToRegion: (page: number, bbox: BBox) => void;
  clearHighlight: () => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
  setZoom: (scale: number) => void;
}
```

All methods are safe to call before the document finishes loading:

- `goToPage` queues the request until the viewer is ready.
- `getCurrentPage` / `getTotalPages` return `0` before load.
- `scrollToRegion` is a no-op before load; `clearHighlight` is always safe.
- `setRotation` accepts only multiples of 90 (others are silently ignored).
- `setZoom` is clamped to pdf.js's supported range (`0.1`..`10`).

### Coordinate System: `BBox`

```ts
/** Normalized bounding box: [x0, y0, x1, y1] */
type BBox = [x0: number, y0: number, x1: number, y1: number];
```

| Convention | Choice              | Rationale                                                          |
| ---------- | ------------------- | ------------------------------------------------------------------ |
| Range      | Integers `0..1000`  | Lossless serialization; matches upstream PageIndex block bbox.    |
| Origin     | Page's **top-left** | Same as CSS; avoids viewport / PDF-user-space runtime branching.   |
| Y axis     | Points **down**     | Same as CSS, **opposite** to PDF user space (which is bottom-up). |
| Cross-page | Not allowed         | Each bbox is single-page; callers express multi-page regions as a list of `(page, bbox)` pairs. |

Coordinate transforms (viewport ↔ PDF user space) are centralized in the package's internal `coords.ts`. Rotation handling delegates to pdf.js's own `viewport.convertToViewportRectangle(...)`, so highlights remain stable under any rotation/scale combination without consumer-side branching.

#### `scrollToRegion(page, bbox)` semantics

1. The viewer fetches the target `PDFPageProxy` and computes an XYZ destination in PDF user space.
2. `pdfViewer.scrollPageIntoView({ pageNumber, destArray, allowNegativeOffset: false })` scrolls the container. The vertical anchor is the bbox's midpoint — the highlight is not clipped by the viewport's top edge.
3. A single overlay is rendered over the region. Subsequent `scrollToRegion` calls replace the active highlight; `clearHighlight` removes it.

Zero-area bboxes (e.g. `[500, 500, 500, 500]`) are accepted and degrade to a page-anchor scroll without rendering an invisible overlay.

### Error classification

`onLoadError` receives one of three typed subclasses (all re-exported from the package), with the raw upstream error preserved as `.cause`:

| Class                | Trigger                                                                       |
| -------------------- | ----------------------------------------------------------------------------- |
| `PdfDownloadError`   | HTTP 4xx/5xx, missing file, generic fetch failure. Has `url` and `status`.   |
| `PdfDecodeError`     | Bytes arrived but pdf.js could not parse them.                                |
| `PdfCorsError`       | Browser blocked the cross-origin fetch.                                       |

Consumers can branch on `error instanceof PdfCorsError` to drive a "the PDF is hosted on an origin that blocks CORS — switch to a proxied URL" UX, for example.

## Subcomponents

Static subcomponents share state via `usePdfContext()`. They can be used as `<PdfViewer.X />` (no extra import) or imported by name for à-la-carte layouts.

```tsx
import {
  PdfViewer,
  Toolbar,         // = PdfViewer.Toolbar
  ZoomControls,    // = PdfViewer.ZoomControls
  PageIndicator,   // = PdfViewer.PageIndicator
  RotationControl, // = PdfViewer.RotationControl
  PdfSkeleton,     // = PdfViewer.Skeleton
  usePdfContext,
} from "@pageindex/pdf-viewer";
```

- **`<PdfViewer.Toolbar position="top" | "bottom" />`** — horizontal row with the default `[PageIndicator] | [ZoomControls] | [RotationControl]` layout. Pass `children` to override the inner layout while keeping the shell.
- **`<PdfViewer.PageIndicator editable />`** — `‹ [N] / [total] ›`. Input commits on Enter or blur and clamps to `[1, totalPages]`.
- **`<PdfViewer.ZoomControls presets={[0.5, 1, 1.5, 2]} />`** — `[−] [100%] [+] [preset dropdown]`. Step factor is 1.1×; the current-zoom label resets to 100% on click.
- **`<PdfViewer.RotationControl />`** — single button that cycles through `0° → 90° → 180° → 270° → 0°`.
- **`<PdfViewer.Skeleton count={3} delayMs={100} />`** — A4-portrait shimmer placeholders. Honours `prefers-reduced-motion`.

### `usePdfContext()`

```ts
interface PdfContextValue {
  currentPage: number;            // 1-based, 0 before load
  totalPages:  number;            // 0 before load
  zoom:        number;            // 1 = 100%
  rotation:    0 | 90 | 180 | 270;
  isLoading:   boolean;           // true while document is in flight
  setPage:     (page: number) => void;
  setZoom:     (zoom: number) => void;
  setRotation: (rotation: 0 | 90 | 180 | 270) => void;
}
```

Throws synchronously when called outside a `<PdfViewer />` subtree. The hook keeps the imperative handle, the controlled `currentPage` prop, and your own custom controls in lock-step — there is exactly one source of truth (the pdf.js viewer instance).

## Theming

The viewer ships pure CSS with no Tailwind dependency at runtime. Customize via CSS variables on any ancestor:

| Variable                          | Default                  | Affects                                  |
| --------------------------------- | ------------------------ | ---------------------------------------- |
| `--pdfv-background`               | `rgb(240 240 240)`       | Viewer gutter and skeleton background    |
| `--pdfv-highlight-color`          | `rgb(147 197 253 / 0.5)` | `scrollToRegion` overlay fill            |
| `--pdfv-border`                   | `rgb(229 231 235)`       | Toolbar dividers and button borders      |
| `--pdfv-toolbar-bg`               | `rgb(248 250 252)`       | Toolbar background                       |
| `--pdfv-toolbar-fg`               | `rgb(31 41 55)`          | Toolbar foreground                       |
| `--pdfv-toolbar-button-bg`        | `#fff`                   | Toolbar button background                |
| `--pdfv-toolbar-button-hover-bg`  | `rgb(243 244 246)`       | Toolbar button hover background          |
| `--pdfv-toolbar-muted`            | `rgb(107 114 128)`       | Toolbar separators                       |
| `--pdfv-focus-ring`               | `rgb(59 130 246)`        | Input focus outline                      |
| `--pdfv-skeleton-color`           | `rgb(220 220 220)`       | Skeleton base color                      |
| `--pdfv-skeleton-highlight`       | `rgb(235 235 235)`       | Skeleton shimmer peak                    |

All selectors are wrapped in `:where(...)` so override specificity is zero — consumer styles win without `!important`.

## Integration Notes

### Next.js (App Router + Turbopack)

Mount the viewer inside a client component (`"use client"`). pdf.js touches `window` synchronously on import and cannot run during SSR.

If you hit `"Can't resolve pdfjs-dist/build/pdf.worker.min.mjs"` in dev under Turbopack, add the package to `transpilePackages`:

```ts
// next.config.ts
import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@pageindex/pdf-viewer"],
};
export default config;
```

Serve the worker from `public/static/pdfjs/` (see [Worker Configuration](#worker-configuration)) — Next.js maps everything under `public/` to the site root, so `configurePdfWorker("/static/pdfjs/pdf.worker.min.mjs")` resolves correctly in both dev and production.

### Tailwind

The viewer does not depend on Tailwind at runtime, but if your app's Tailwind purge config is aggressive and you reference the viewer's class names from your own JSX (e.g. for theming overrides), include the package in `content`:

```ts
// tailwind.config.ts
export default {
  content: [
    "./app/**/*.{ts,tsx}",
    "./node_modules/@pageindex/pdf-viewer/dist/**/*.{js,mjs}",
  ],
};
```

Strictly speaking this is only necessary if you intend to extend viewer styling with Tailwind utility classes — the built-in CSS variables (see [Theming](#theming)) cover most theming needs without it.

### Server-side rendering

The viewer is client-only. Wrap usage in a "use client" boundary (Next.js App Router) or hydrate-only component (Remix / TanStack Start). Calling `getDocument` or instantiating pdf.js's `PDFViewer` during SSR throws because pdf.js reaches for `window`, `document`, and `Worker` synchronously.

## Development

```bash
pnpm install
pnpm dev              # tsdown --watch
pnpm storybook        # localhost:6006
pnpm test             # vitest
pnpm typecheck
pnpm lint
pnpm build
pnpm build-storybook  # static demo
pnpm e2e              # Playwright (against Storybook)
```

Sample PDFs used in tests and stories are generated on the fly:

```bash
pnpm gen:sample-pdf   # → test/fixtures/sample.pdf
pnpm gen:large-pdf    # → test/fixtures/large.pdf (50 pages, for virtualization tests)
```

## License

[MIT](./LICENSE) — same protocol as pdf.js so this package can re-export pdf.js's CSS without license friction.
