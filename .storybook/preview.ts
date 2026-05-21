import type { Preview } from "@storybook/react-vite";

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
