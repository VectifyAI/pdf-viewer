import { useContext, useSyncExternalStore } from "react";

import { PdfContext } from "../context/pdf-context";
import { INITIAL_STATE, type PdfStore, type PdfStoreState } from "../context/pdf-store";

/**
 * Read the live {@link PdfStore} for the current `<PdfViewer />`. Throws
 * synchronously when called outside a `<PdfViewer />` subtree so misuse is
 * loud at the first render.
 */
export function usePdfStore(): PdfStore {
  const store = useContext(PdfContext);
  if (store === null) {
    throw new Error("usePdfStore (and the granular hooks) must be used within <PdfViewer>");
  }
  return store;
}

/**
 * Subscribe to a single field of the store. The selector is invoked on every
 * notification and the result is fed to React via `useSyncExternalStore`. As
 * long as the selector returns a value that is `===` to the previous one
 * (primitives, or stably-referenced objects), React will skip rerendering the
 * caller — this is what makes the granular hooks
 * (`usePdfPage`/`usePdfZoom`/...) genuinely isolated.
 *
 * **Selector contract:** return primitives (numbers, booleans) or a stable
 * reference. Returning a fresh object literal on every call defeats the
 * bailout and the consumer rerenders on every store update. The built-in
 * granular hooks compose multiple primitive selectors so consumer code never
 * has to think about this.
 */
export function usePdfSelector<T>(selector: (state: PdfStoreState) => T): T {
  const store = usePdfStore();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(INITIAL_STATE),
  );
}
