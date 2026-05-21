import type { Preview } from "@storybook/react-vite";

// Storybook plays the consumer role here: as documented in the README, pdf.js's
// own viewer CSS must be imported once at app root so the bundler can resolve
// its relative `url(./images/...)` SVG assets. Without this, page rendering
// works but text/annotation layers, toolbars, and link styles lose their look.
import "pdfjs-dist/web/pdf_viewer.css";
import { configurePdfWorker } from "../src";

// Configure pdf.js once per Storybook session. `staticDirs` (see main.ts)
// serves the worker at `/pdfjs/pdf.worker.min.mjs`.
configurePdfWorker("/pdfjs/pdf.worker.min.mjs");

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
  },
};

export default preview;
