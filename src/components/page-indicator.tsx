import { useState } from "react";

import { usePdfContext } from "../context/pdf-context";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

interface PageIndicatorProps {
  /**
   * When `true` (default), the current-page slot is an `<input>` that accepts
   * a 1-based page number and commits on Enter / blur. When `false`, the
   * slot is read-only text.
   */
  editable?: boolean;
  /** Extra class on the outermost element. */
  className?: string;
}

/**
 * Default page-position UI: `‹ [N] / [total] ›`.
 *
 * The input value is local state while the user is typing — committing only
 * on Enter or blur keeps the parent from rerendering on every keystroke and
 * lets the user freely edit invalid intermediate values (e.g. clearing the
 * field to retype it). When the commit lands, validation rules:
 *
 *   - Empty / non-numeric / `< 1` / `> totalPages` → revert to the live
 *     `currentPage` from context, no jump.
 *   - Otherwise → call `setPage(N)`. The viewer fires `pagechanging`,
 *     context updates, and the input snaps to the new value on the next
 *     render via the controlled-value bridge.
 *
 * The previous/next buttons clamp at `[1, totalPages]`; pressing them at the
 * boundary is a no-op.
 */
export function PageIndicator({ editable = true, className }: PageIndicatorProps) {
  const { currentPage, totalPages, setPage } = usePdfContext();
  const [draft, setDraft] = useState<string | null>(null);

  // While the user is mid-edit, show their literal keystrokes. Otherwise mirror
  // the context. Comparing against `currentPage` (rather than holding draft
  // forever) means an external `ref.goToPage(N)` or `currentPage` prop change
  // immediately propagates into the visible value — the toolbar always shows
  // what the viewer is actually on.
  const displayValue = draft ?? String(currentPage);

  const previousDisabled = totalPages === 0 || currentPage <= 1;
  const nextDisabled = totalPages === 0 || currentPage >= totalPages;

  const commit = (rawValue: string): void => {
    const trimmed = rawValue.trim();
    if (trimmed === "") {
      setDraft(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(null);
      return;
    }
    const rounded = Math.trunc(parsed);
    if (rounded < 1 || (totalPages > 0 && rounded > totalPages)) {
      setDraft(null);
      return;
    }
    setDraft(null);
    setPage(rounded);
  };

  return (
    <div
      className={["pdfv-page-indicator", className].filter(Boolean).join(" ")}
      data-pdfv-page-indicator=""
    >
      <button
        type="button"
        className="pdfv-toolbar-button"
        aria-label="Previous page"
        disabled={previousDisabled}
        onClick={() => {
          if (currentPage > 1) {
            setPage(currentPage - 1);
          }
        }}
      >
        <ChevronLeftIcon />
      </button>
      {editable ? (
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          className="pdfv-page-indicator-input"
          aria-label="Page number"
          // We intentionally render the displayValue (draft-aware) rather than
          // a separate uncontrolled mirror; that way the input is fully
          // controlled and external page changes flow in immediately.
          value={displayValue}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(event.currentTarget.value);
            } else if (event.key === "Escape") {
              event.preventDefault();
              setDraft(null);
              event.currentTarget.blur();
            }
          }}
        />
      ) : (
        <output className="pdfv-page-indicator-value" aria-label="Current page">
          {currentPage || 0}
        </output>
      )}
      <span className="pdfv-page-indicator-separator" aria-hidden="true">
        /
      </span>
      <output className="pdfv-page-indicator-total" aria-label="Total pages">
        {totalPages || 0}
      </output>
      <button
        type="button"
        className="pdfv-toolbar-button"
        aria-label="Next page"
        disabled={nextDisabled}
        onClick={() => {
          if (totalPages > 0 && currentPage < totalPages) {
            setPage(currentPage + 1);
          }
        }}
      >
        <ChevronRightIcon />
      </button>
    </div>
  );
}
