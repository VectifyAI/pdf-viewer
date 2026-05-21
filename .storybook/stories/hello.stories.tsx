import type { Meta, StoryObj } from "@storybook/react-vite";

function Hello() {
  return (
    <div
      style={{
        padding: "32px",
        fontFamily: "system-ui, -apple-system, sans-serif",
        fontSize: "16px",
        color: "#374151",
      }}
    >
      <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>
        @pageindex/pdf-viewer dev sandbox
      </h1>
      <p style={{ marginTop: "8px", color: "#6b7280" }}>
        Phase 0 scaffolding placeholder. PdfViewer stories arrive in Phase 1.
      </p>
    </div>
  );
}

const meta: Meta<typeof Hello> = {
  title: "Hello",
  component: Hello,
};

export default meta;

type Story = StoryObj<typeof Hello>;

export const Default: Story = {};
