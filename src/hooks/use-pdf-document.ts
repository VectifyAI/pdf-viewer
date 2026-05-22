import { usePdfSelector } from "./use-pdf-store";

/**
 * Document-level loading state. Subscribes only to `isLoading` — rerenders
 * when the document transitions in and out of the loading window.
 */
export function usePdfDocument(): { isLoading: boolean } {
  const isLoading = usePdfSelector((s) => s.isLoading);
  return { isLoading };
}
