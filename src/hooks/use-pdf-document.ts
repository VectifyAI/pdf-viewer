import { usePdfSelector } from "./use-pdf-store";

/** Document loading state. Rerenders only on the loading-window transition. */
export function usePdfDocument(): { isLoading: boolean } {
  const isLoading = usePdfSelector((s) => s.isLoading);
  return { isLoading };
}
