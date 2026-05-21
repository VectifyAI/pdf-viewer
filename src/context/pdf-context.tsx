import { createContext, useContext } from "react";

/**
 * Phase 1 placeholder. The real shape — viewer instance, current page,
 * total pages, scale, etc. — is filled in by P5 when subcomponents
 * (`PdfViewer.Toolbar`, `PdfViewer.PageIndicator`, ...) start consuming it.
 *
 * Exported here so later phases can extend without churning the public
 * module graph.
 */
export interface PdfContextValue {
  readonly _placeholder?: never;
}

const PdfContext = createContext<PdfContextValue | null>(null);

export const PdfProvider = PdfContext.Provider;

export function usePdfContext(): PdfContextValue {
  const value = useContext(PdfContext);
  if (value === null) {
    throw new Error("usePdfContext must be called inside a <PdfViewer /> subtree.");
  }
  return value;
}
