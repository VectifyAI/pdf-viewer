/**
 * Detect a development build for gating one-shot DX warnings.
 *
 * Probe order matters: Vite-family tools (Vite / Vitest / Rolldown) do NOT
 * polyfill `process`, so checking `process.env.NODE_ENV` first would force
 * every Vite consumer into the production branch.
 *
 *   1. `import.meta.env.DEV` — Vite / Vitest / Rolldown.
 *   2. `process.env.NODE_ENV` — Webpack / Next / esbuild / tsup / Node.
 *   3. Default `true` — surfacing the warning is safer than swallowing it.
 */
export function isDevEnv(): boolean {
  try {
    // `import.meta.env` can be undefined (plain Node) or throw under some
    // CommonJS-interop runtimes.
    const env = (import.meta as ImportMeta & { env?: { DEV?: unknown } }).env;
    if (env && typeof env.DEV === "boolean") {
      return env.DEV;
    }
  } catch {}
  if (typeof process !== "undefined" && process.env?.NODE_ENV) {
    return process.env.NODE_ENV !== "production";
  }
  return true;
}
