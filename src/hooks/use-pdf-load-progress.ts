import type { LoadProgress } from "../context/pdf-store";
import { usePdfSelector } from "./use-pdf-store";

/**
 * Bytes downloaded vs total for the current document. Returns `null` until
 * pdf.js fires the first `onProgress` event — and stays `null` for sources
 * that don't stream (e.g. `data:` URLs).
 *
 * `total` may be `0` when the server omits `Content-Length`; consumers
 * should treat that as "unknown" and fall back to an indeterminate spinner
 * rather than a percentage.
 *
 * Reset to `null` on every URL change / session remount.
 */
export function usePdfLoadProgress(): LoadProgress | null {
  return usePdfSelector((s) => s.loadProgress);
}
