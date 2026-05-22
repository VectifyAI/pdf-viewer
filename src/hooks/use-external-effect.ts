import { type DependencyList, type EffectCallback, useEffect } from "react";

/**
 * Sync React state to an external mutable system (pdf.js viewer, DOM, event
 * bus). The `no-useeffect` policy permits `useEffect` for this case only;
 * naming the call site makes the bridging intent explicit. Don't use for
 * derived state or data fetching.
 */
export function useExternalEffect(effect: EffectCallback, deps: DependencyList): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: sanctioned wrapper, deps are explicit by design
  useEffect(effect, deps); // eslint-disable-line react-hooks/exhaustive-deps -- sanctioned wrapper, see no-useeffect skill
}
