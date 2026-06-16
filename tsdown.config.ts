import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  // Down-level our own output to the legacy pdf.js floor (syntax only).
  target: "es2020",
  // tsdown auto-externalizes peerDependencies from package.json.
  // No CSS configuration: this package is fully headless — every layout and
  // visual rule is inlined as a React `style` prop on the component itself.
});
