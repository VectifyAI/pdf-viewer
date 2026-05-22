import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts"],
  format: ["esm"],
  dts: true,
  clean: true,
  // tsdown auto-externalizes peerDependencies from package.json.
  // No CSS configuration: this package is fully headless — every layout and
  // visual rule is inlined as a React `style` prop on the component itself.
});
