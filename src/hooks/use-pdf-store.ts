import { useContext, useSyncExternalStore } from "react";

import { PdfContext } from "../context/pdf-context";
import { INITIAL_STATE, type PdfStore, type PdfStoreState } from "../context/pdf-store";

/** Throws when called outside a `<PdfViewer />` subtree. */
export function usePdfStore(): PdfStore {
  const store = useContext(PdfContext);
  if (store === null) {
    throw new Error("usePdfStore (and the granular hooks) must be used within <PdfViewer>");
  }
  return store;
}

/**
 * Subscribe to a single field. **Selector contract:** return a primitive or
 * stable reference. Returning a fresh object literal defeats React's bailout
 * and forces a rerender on every store update.
 */
export function usePdfSelector<T>(selector: (state: PdfStoreState) => T): T {
  const store = usePdfStore();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(INITIAL_STATE),
  );
}
