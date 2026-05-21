import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: ["./stories/**/*.stories.@(ts|tsx)"],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  addons: [],
  // Serve the pdf.js worker and the fixture PDF from `/`. The worker is
  // consumer-supplied at runtime (peer-dep model); we copy a build-time fresh
  // copy here so stories load instantly without a postinstall step.
  staticDirs: ["./public"],
  typescript: {
    check: false,
  },
};

export default config;
