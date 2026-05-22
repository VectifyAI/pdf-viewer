import { version as installedPdfjsVersion } from "pdfjs-dist";

/** Lowest pdf.js version this viewer has been verified against. */
export const EXPECTED_PDFJS_VERSION_MAJOR = 5;
export const EXPECTED_PDFJS_VERSION_MIN_MINOR = 5;

let alreadyChecked = false;

/**
 * Warn (once per process) when the installed `pdfjs-dist` major.minor is
 * older than expected. Loose: patch is ignored. Advisory: never throws —
 * pdf.js's own errors will surface via {@link PdfDownloadError} /
 * {@link PdfDecodeError} for genuinely incompatible versions. Warns in prod
 * too (consumers can pin a bad version after publish).
 *
 * @param injectedVersion Override for tests; defaults to `pdfjs-dist`'s
 *   `version` export.
 */
export function checkPdfjsVersion(injectedVersion?: string): void {
  if (alreadyChecked) {
    return;
  }
  alreadyChecked = true;

  const versionString = injectedVersion ?? installedPdfjsVersion;
  if (typeof versionString !== "string" || versionString.length === 0) {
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

/** @internal Reset the one-shot guard for tests. */
export function _resetPdfjsVersionCheckForTests(): void {
  alreadyChecked = false;
}

/** @internal Pure helper extracted for testability. */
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
  // Anchored match tolerates suffixes like "-beta"; malformed strings return null.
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
