import type { ScrollMode, SpreadMode } from "../context/pdf-store";
import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/**
 * Layout state: vertical scroll vs horizontal vs wrapped grid vs single-page,
 * and odd/even/none page spreads (book layouts). Rerenders only when one of
 * those two values changes.
 *
 * Setters are pass-throughs to pdf.js's `PDFViewer.scrollMode` /
 * `spreadMode` setters; the store mirrors them via `scrollmodechanged` /
 * `spreadmodechanged` events, so a write here and a `pdfViewer.scrollMode =`
 * write elsewhere both reflect the same value.
 */
export function usePdfLayout(): {
  scrollMode: ScrollMode;
  spreadMode: SpreadMode;
  setScrollMode: (mode: ScrollMode) => void;
  setSpreadMode: (mode: SpreadMode) => void;
} {
  const scrollMode = usePdfSelector((s) => s.scrollMode);
  const spreadMode = usePdfSelector((s) => s.spreadMode);
  const store = usePdfStore();
  return {
    scrollMode,
    spreadMode,
    setScrollMode: store.setScrollMode,
    setSpreadMode: store.setSpreadMode,
  };
}
