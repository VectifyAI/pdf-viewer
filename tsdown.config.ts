import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  // Preserve `import "./styles.css"` in the JS output so consumers automatically
  // pull in the CSS when they `import "@pageindex/pdf-viewer"` — no separate
  // `import "@pageindex/pdf-viewer/styles.css"` required.
  css: {
    inject: true,
  },
  // tsdown auto-externalizes peerDependencies from package.json.
});
