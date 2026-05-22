import { usePdfSelector, usePdfStore } from "./use-pdf-store";

/** Page state. Rerenders only on `currentPage`/`totalPages` change. */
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
