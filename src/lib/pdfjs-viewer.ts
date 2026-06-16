// Legacy viewer build — must track ./pdfjs so both resolve the same core
// module instance (else GlobalWorkerOptions desyncs).
export * from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
