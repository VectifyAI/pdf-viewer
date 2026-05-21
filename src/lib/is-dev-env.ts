/**
 * Detects whether the consumer is running in a development build. Used to gate
 * one-shot DX warnings — they MUST surface in dev (Vite, Webpack, Next, plain
 * Node) and MUST stay silent in production builds.
 *
 * The order of probes matters: Vite-family tools (Vite / Vitest / Rolldown)
 * deliberately do NOT polyfill `process`. Checking `process.env.NODE_ENV`
 * first would force every Vite consumer into the production branch — which
 * was the original Phase 2 bug.
 *
 *   1. `import.meta.env.DEV` — Vite / Vitest / Rolldown expose this as a
 *      statically-replaced boolean in user code, and as a runtime-injected
 *      live object inside the dev server / production runtime.
 *   2. `process.env.NODE_ENV` — Webpack / Next / esbuild / tsup replace it
 *      with a string literal at build time, and Node always exposes it
 *      directly.
 *   3. Default to dev. If no bundler signal is available, surfacing the
 *      warning is strictly less harmful than swallowing it; consumers can
 *      explicitly opt out by setting `process.env.NODE_ENV = "production"`
 *      on the global.
 */
export function isDevEnv(): boolean {
  try {
    // `import.meta` is always defined in an ESM module, but `import.meta.env`
    // can be `undefined` (plain Node) or throw under some CommonJS-interop
    // runtimes. Wrap defensively so the fallback path can run.
    const env = (import.meta as ImportMeta & { env?: { DEV?: unknown } }).env;
    if (env && typeof env.DEV === "boolean") {
      return env.DEV;
    }
  } catch {
    // Fall through to the next probe.
  }
  if (typeof process !== "undefined" && process.env?.NODE_ENV) {
    return process.env.NODE_ENV !== "production";
  }
  return true;
}
