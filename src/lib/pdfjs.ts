// Re-export the *legacy* pdf.js build (polyfilled). The modern build calls
// URL.parse / Map.prototype.getOrInsertComputed natively and throws on browsers
// lacking them. Import pdf.js only through this seam, never `pdfjs-dist`.
export * from "pdfjs-dist/legacy/build/pdf.mjs";
