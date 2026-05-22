import { type EffectCallback, useEffect } from "react";

/**
 * Mount/unmount-only effect — the only sanctioned use of `useEffect` here
 * (see `no-useeffect` policy). For reacting to changing values, use derived
 * state, data-fetching libs, event handlers, or `key`-driven remounts.
 */
export function useMountEffect(effect: EffectCallback): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: sanctioned wrapper, see no-useeffect skill
  useEffect(effect, []); // eslint-disable-line react-hooks/exhaustive-deps -- sanctioned wrapper, see no-useeffect skill
}
