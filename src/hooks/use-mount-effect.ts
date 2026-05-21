import { type EffectCallback, useEffect } from "react";

/**
 * Runs `effect` once on mount and tears it down on unmount. The only sanctioned
 * use of `useEffect` in this codebase — direct `useEffect` is banned by policy
 * (see `no-useeffect` skill).
 *
 * For "react to changing values" use derived state (Rule 1), data-fetching
 * libraries (Rule 2), event handlers (Rule 3), or `key`-driven remounts
 * (Rule 5). `useMountEffect` is reserved for one-time external-system sync
 * — DOM bridges, third-party widget setup, browser-API subscriptions.
 */
export function useMountEffect(effect: EffectCallback): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: sanctioned wrapper, see no-useeffect skill
  useEffect(effect, []); // eslint-disable-line react-hooks/exhaustive-deps -- sanctioned wrapper, see no-useeffect skill
}
