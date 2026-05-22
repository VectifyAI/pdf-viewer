import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/**
 * Page-related state and controls. Subscribes only to `currentPage` and
 * `totalPages` — components reading from this hook do **not** rerender when
 * zoom or rotation change.
 *
 * `setPage` is stable across renders (it's a method on the store instance,
 * which is stable for the lifetime of the `<PdfViewer />` mount).
 */
export function usePdfPage(): {
  currentPage: number;
  totalPages: number;
  setPage: (page: number) => void;
} {
  const currentPage = usePdfSelector((s) => s.currentPage);
  const totalPages = usePdfSelector((s) => s.totalPages);
  const store = usePdfStore();
  return { currentPage, totalPages, setPage: store.setPage };
}
