/**
 * Sample postinstall script for consumers of `@pageindex/pdf-viewer`.
 *
 * pdf.js ships its worker (`pdf.worker.min.mjs`), CMaps, and standard fonts as
 * static assets in `pdfjs-dist`. The viewer package deliberately does NOT
 * bundle them (see § 4.1 of the design doc: peer-dep strategy + § 8.1: worker
 * asset strategy), so each consuming app is responsible for serving them
 * itself. The recommended pattern is to copy them into the app's public
 * directory at install time.
 *
 * Usage in a Next.js / Vite app:
 *
 *   1. Drop this file at `scripts/copy-pdfjs-assets.mjs`.
 *   2. Add a `postinstall` hook to `package.json`:
 *        "postinstall": "node scripts/copy-pdfjs-assets.mjs"
 *   3. Call `configurePdfWorker("/static/pdfjs/pdf.worker.min.mjs")` once at
 *      app startup before mounting `<PdfViewer />`.
 *
 * The script only depends on `node:fs` and `node:path` so it runs identically
 * under pnpm, npm, and yarn — no package-manager-specific assumptions.
 */
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pdfjsRoot = dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")));
const dest = "public/static/pdfjs";

mkdirSync(dest, { recursive: true });
cpSync(join(pdfjsRoot, "build/pdf.worker.min.mjs"), join(dest, "pdf.worker.min.mjs"));
cpSync(join(pdfjsRoot, "cmaps"), join(dest, "cmaps"), { recursive: true });
cpSync(join(pdfjsRoot, "standard_fonts"), join(dest, "standard_fonts"), { recursive: true });

console.log(`Copied pdfjs assets to ${dest}`);
