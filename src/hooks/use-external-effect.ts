import { type DependencyList, type EffectCallback, useEffect } from "react";

/**
 * Semantic wrapper around `useEffect` reserved for **syncing to an external
 * mutable system** (e.g. a pdf.js `PDFViewer`, a DOM element, an event bus).
 *
 * Direct `useEffect` is banned in this codebase by the `no-useeffect` policy
 * for state-from-props synchronization, but the policy explicitly carves out
 * external-system synchronization as a legitimate use case. This hook makes
 * that exception explicit: every call site is documenting that it is bridging
 * React state into a non-React mutable world, not papering over a derivation
 * problem.
 *
 * Rules of thumb:
 * - Use this when the React-owned value must drive a side effect on an
 *   external object (`viewer.currentPageNumber = N`, `element.scrollTop = …`).
 * - Do NOT use this to mirror one piece of React state into another — that's
 *   derived state.
 * - Do NOT use this to fetch data — use a data-fetching library.
 *
 * The signature matches `useEffect` (callback + deps) so existing knowledge
 * transfers; the rename is purely about intent at the call site.
 */
export function useExternalEffect(effect: EffectCallback, deps: DependencyList): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: sanctioned wrapper, deps are explicit by design
  useEffect(effect, deps); // eslint-disable-line react-hooks/exhaustive-deps -- sanctioned wrapper, see no-useeffect skill
}
