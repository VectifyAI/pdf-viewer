import { createContext } from "react";

import type { PdfStore } from "./pdf-store";

/**
 * Internal context that holds the {@link PdfStore} instance for the current
 * `<PdfViewer />` subtree.
 *
 * Consumers never read this directly — the store interface is intentionally
 * not part of the public API. Instead, they consume granular hooks
 * (`usePdfPage`, `usePdfZoom`, `usePdfRotation`, `usePdfDocument`) or the
 * convenience `usePdfContext` that fans-out to all of them. Each hook
 * subscribes to a single field via {@link usePdfSelector}; React's
 * `useSyncExternalStore` bailout means rerenders are scoped to the
 * components that actually depend on the changed field.
 */
const PdfContext = createContext<PdfStore | null>(null);

export const PdfProvider = PdfContext.Provider;
export { PdfContext };
