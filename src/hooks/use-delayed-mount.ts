import { useState } from "react";

import { useMountEffect } from "./use-mount-effect";

/**
 * Defers a `true` value until `delayMs` after mount. Returns `false`
 * initially and `true` once the timer elapses — typical use is "only show
 * the skeleton if loading takes longer than 100ms" so a fast-resolving fetch
 * does not flash a spinner.
 *
 * @remarks
 * The timer is created in a `useMountEffect` so React 18 StrictMode's
 * double-mount in development resets cleanly: the cleanup clears the pending
 * timeout, and the second mount restarts the countdown. The state is local —
 * we never need to coordinate across instances.
 *
 * Banned-`useEffect` policy compliance: this is a one-shot external timer,
 * exactly the case `useMountEffect` is reserved for. We deliberately do NOT
 * accept a "live" `delayMs` (it's read once on mount); changing it later
 * would require a richer hook than we need today.
 */
export function useDelayedMount(delayMs: number): boolean {
  const [mounted, setMounted] = useState(delayMs <= 0);

  useMountEffect(() => {
    if (delayMs <= 0) {
      // setState already initialised to `true` in this case — no timer
      // needed. We still return a cleanup-able effect to satisfy the
      // signature so callers can rely on the hook always engaging an
      // effect slot.
      return;
    }
    let cancelled = false;
    const handle = setTimeout(() => {
      if (cancelled) {
        return;
      }
      // Guard against a fire that lands after Vitest's jsdom teardown:
      // React's scheduler reaches into `window` on every setState dispatch,
      // and if jsdom is gone we throw an unhandled `ReferenceError: window
      // is not defined`. The cleanup below clears the timer in the normal
      // path; this is the belt-and-braces case where the timer pulled out
      // of the queue between cleanup scheduling and execution.
      if (typeof window === "undefined") {
        return;
      }
      setMounted(true);
    }, delayMs);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  });

  return mounted;
}
