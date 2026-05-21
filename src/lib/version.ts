import { version as installedPdfjsVersion } from "pdfjs-dist";

/**
 * The lowest pdf.js version this viewer has been verified against. Used by
 * {@link checkPdfjsVersion} at mount time to surface a one-shot
 * `console.warn` when the consumer's `pdfjs-dist` version is older than what
 * we wrote the code against.
 *
 * The constants are exported so consumers (and our own tests / Storybook
 * stories) can branch on the same source of truth instead of hardcoding the
 * pair in two places.
 */
export const EXPECTED_PDFJS_VERSION_MAJOR = 5;
export const EXPECTED_PDFJS_VERSION_MIN_MINOR = 5;

let alreadyChecked = false;

/**
 * Compare the installed `pdfjs-dist` version to
 * {@link EXPECTED_PDFJS_VERSION_MAJOR}.{@link EXPECTED_PDFJS_VERSION_MIN_MINOR}
 * and surface a `console.warn` when the installed major.minor pair is older.
 *
 * Semantics:
 * - **First call wins**. Subsequent calls within the same process are
 *   no-ops so a remount storm cannot fill the dev console with copies of
 *   the same warning. Tests can reset this with
 *   {@link _resetPdfjsVersionCheckForTests}.
 * - **Loose comparison**. We only compare `major` and `minor`; patch is
 *   ignored. A consumer on `5.7.x` matches an expectation of `5.5`. A
 *   consumer on `5.4.x` triggers the warning; so does `4.x`.
 * - **Warn in production too**. Version drift is real even in prod
 *   (consumers can pin to a bad version after the package is published),
 *   so we don't gate the warning on `isDevEnv()`. The cost is a single
 *   `console.warn` line; the benefit is catching real mismatches in the
 *   field.
 * - **Never throw**. The warning is advisory. If a consumer is on an
 *   incompatible version, pdf.js's own runtime errors will surface
 *   through the {@link PdfDownloadError} / {@link PdfDecodeError} channel
 *   anyway; we don't want this helper to block rendering for what may
 *   well be a benign version skew.
 *
 * @param injectedVersion Optional override for the installed version
 *  string. Defaults to the `version` re-export from `pdfjs-dist`. Used by
 *  tests to simulate mismatched versions without monkey-patching the
 *  module.
 */
export function checkPdfjsVersion(injectedVersion?: string): void {
  if (alreadyChecked) {
    return;
  }
  alreadyChecked = true;

  const versionString = injectedVersion ?? installedPdfjsVersion;
  if (typeof versionString !== "string" || versionString.length === 0) {
    // pdfjs-dist normally exposes `version` as a string; if it ever stops
    // doing so, log once so we notice and update the helper, then return.
    console.warn(
      "[@pageindex/pdf-viewer] Could not read pdfjs-dist version. Skipping version check.",
    );
    return;
  }

  const parsed = parseMajorMinor(versionString);
  if (!parsed) {
    console.warn(
      `[@pageindex/pdf-viewer] Could not parse pdfjs-dist version "${versionString}". ` +
        "Skipping version check.",
    );
    return;
  }

  const { major, minor } = parsed;
  if (isVersionSatisfied(major, minor)) {
    return;
  }

  console.warn(
    `[@pageindex/pdf-viewer] Installed pdfjs-dist version ${versionString} is older than the ` +
      `expected ${EXPECTED_PDFJS_VERSION_MAJOR}.${EXPECTED_PDFJS_VERSION_MIN_MINOR}+. ` +
      "The viewer may misbehave; please upgrade pdfjs-dist to a compatible version.",
  );
}

/**
 * Internal: reset the one-shot guard so tests can re-run
 * {@link checkPdfjsVersion} deterministically. Not part of the public API.
 *
 * @internal
 */
export function _resetPdfjsVersionCheckForTests(): void {
  alreadyChecked = false;
}

/**
 * Pure helper extracted for testability. Returns whether `major.minor` is
 * `>=` the expected pair using lexicographic comparison.
 *
 * @internal
 */
export function isVersionSatisfied(major: number, minor: number): boolean {
  if (major > EXPECTED_PDFJS_VERSION_MAJOR) {
    return true;
  }
  if (major < EXPECTED_PDFJS_VERSION_MAJOR) {
    return false;
  }
  return minor >= EXPECTED_PDFJS_VERSION_MIN_MINOR;
}

function parseMajorMinor(versionString: string): { major: number; minor: number } | null {
  // pdf.js publishes plain `MAJOR.MINOR.PATCH` strings (e.g. "5.7.284"). We
  // tolerate suffixes like "-beta" by matching at the start with a leading
  // anchor — a malformed string returns null instead of throwing.
  const match = /^(\d+)\.(\d+)/.exec(versionString);
  if (!match) {
    return null;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) {
    return null;
  }
  return { major, minor };
}
