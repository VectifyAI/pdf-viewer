#!/usr/bin/env node
// One-shot script that produces `test/fixtures/sample.pdf`: a 3-page A4 document
// with selectable body text + one external link annotation. Used by both the
// vitest suite (as a fixture) and Storybook (copied to `.storybook/public/`).
//
// Run with: `corepack pnpm gen:sample-pdf`

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUTPUT = join(ROOT, "..", "test", "fixtures", "sample.pdf");

const PAGE_BODIES = [
  {
    title: "Page One",
    paragraphs: [
      "This is a fixture PDF generated for @pageindex/pdf-viewer.",
      "Use the mouse to verify that this text is selectable.",
      "The next page demonstrates text spanning multiple lines.",
    ],
  },
  {
    title: "Page Two",
    paragraphs: [
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
      "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
      "Ut enim ad minim veniam, quis nostrud exercitation ullamco.",
      "Hover the cursor over this paragraph: the viewer should switch to",
      "an I-beam cursor when the text layer is enabled.",
    ],
  },
  {
    title: "Page Three",
    paragraphs: [
      "The link below exercises the annotation layer.",
      "When renderAnnotationLayer is true it should be clickable.",
    ],
  },
];

const A4 = { width: 595.28, height: 841.89 };

async function main() {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle("pdf-viewer sample fixture");
  pdfDoc.setAuthor("@pageindex/pdf-viewer");
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  for (let i = 0; i < PAGE_BODIES.length; i++) {
    const body = PAGE_BODIES[i];
    const page = pdfDoc.addPage([A4.width, A4.height]);

    page.drawText(body.title, {
      x: 72,
      y: A4.height - 96,
      size: 28,
      font: boldFont,
      color: rgb(0.13, 0.13, 0.15),
    });

    let cursorY = A4.height - 148;
    for (const line of body.paragraphs) {
      page.drawText(line, {
        x: 72,
        y: cursorY,
        size: 14,
        font,
        color: rgb(0.2, 0.2, 0.22),
      });
      cursorY -= 22;
    }

    // Page-number footer (helps visually verify scrolling in Storybook).
    page.drawText(`Page ${i + 1} of ${PAGE_BODIES.length}`, {
      x: A4.width - 168,
      y: 48,
      size: 10,
      font,
      color: rgb(0.45, 0.45, 0.5),
    });
  }

  // Add an annotation-layer link on the last page so the
  // `WithAnnotationLayer` story has something to demonstrate.
  const lastPage = pdfDoc.getPage(PAGE_BODIES.length - 1);
  const linkText = "https://github.com/vectify-ai/pdf-viewer";
  lastPage.drawText(linkText, {
    x: 72,
    y: A4.height - 280,
    size: 12,
    font,
    color: rgb(0.13, 0.36, 0.78),
  });
  const linkAnnot = pdfDoc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [72, A4.height - 290, 72 + 230, A4.height - 268],
    Border: [0, 0, 0],
    A: {
      Type: "Action",
      S: "URI",
      URI: linkText,
    },
  });
  const linkRef = pdfDoc.context.register(linkAnnot);
  lastPage.node.set(pdfDoc.context.obj("Annots"), pdfDoc.context.obj([linkRef]));

  const bytes = await pdfDoc.save();
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, bytes);
  console.log(`Wrote ${OUTPUT} (${bytes.byteLength} bytes, ${PAGE_BODIES.length} pages)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
